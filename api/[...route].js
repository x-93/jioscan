const { wrpcCall, bytesToHex, hexToBytes, formatBlock, formatTx, buildDagWindow } = require("./_rpc");

const isZeroHash = (h) => !h || /^0+$/.test(bytesToHex(h));

function getDagSeeds(dag) {
  const seeds = [];
  if (!isZeroHash(dag.sink)) seeds.push(dag.sink);
  if (Array.isArray(dag.tip_hashes)) {
    for (const t of dag.tip_hashes) {
      if (!isZeroHash(t)) seeds.push(t);
    }
  }
  if (seeds.length === 0 && !isZeroHash(dag.pruning_point_hash)) {
    seeds.push(dag.pruning_point_hash);
  }
  return seeds;
}

// In-memory block cache for warm serverless invocations so /api/live only fetches new blocks.
const liveBlockCache = new Map();

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.status(200).end();
    return;
  }

  const urlPath = (req.url || "/").split("?")[0].replace(/^\/api/, "") || "/";
  const parts = urlPath.split("/").filter(Boolean);

  try {
    // GET /live (polling endpoint for latest blocks, txs, blueScore, mempool)
    if (parts[0] === "live") {
      res.setHeader("Cache-Control", "s-maxage=2, stale-while-revalidate=2");
      const [dagResp, infoResp] = await Promise.all([
        wrpcCall("GetBlockDagInfo"),
        wrpcCall("GetInfo"),
      ]);
      const dag = (dagResp && dagResp.GetBlockDagInfo) || {};
      const info = (infoResp && infoResp.GetInfo) || {};
      const blocks = [];
      const isZeroHash = (h) => !h || /^0+$/.test(bytesToHex(h));
      let curHash = !isZeroHash(dag.sink)
        ? dag.sink
        : (!isZeroHash(dag.tip_hashes && dag.tip_hashes[0]) ? dag.tip_hashes[0] : dag.pruning_point_hash);
      const seen = new Set();

      for (let i = 0; i < 12 && curHash; i++) {
        const hex = bytesToHex(curHash);
        if (seen.has(hex)) break;
        seen.add(hex);

        const cached = liveBlockCache.get(hex);
        if (cached) {
          blocks.push(cached.block);
          curHash = cached.parentHash;
          continue;
        }

        const br = await wrpcCall({
          GetBlock: { hash: curHash, include_transactions: true },
        }).catch(() => null);
        const blk = br && br.GetBlock && br.GetBlock.block;
        if (!blk || !blk.header) break;
        const h = blk.header;
        const txs = (blk.transactions || []).map((t) => ({
          txId: bytesToHex(t.id),
          outputs: (t.outputs || []).map((out) => [
            bytesToHex(out.scriptPublicKey && out.scriptPublicKey.script).slice(0, 42) || "coinbase",
            Number(out.value || 0),
          ]),
        }));
        const formatted = {
          block_hash: hex,
          timestamp: Number(h.timestamp || 0),
          blueScore: Number(h.blueScore || h.daaScore || 0),
          txCount: txs.length,
          txs,
        };
        const parentHash =
          Array.isArray(h.parentsByLevel) && h.parentsByLevel[0] && h.parentsByLevel[0][0]
            ? h.parentsByLevel[0][0]
            : null;

        liveBlockCache.set(hex, { block: formatted, parentHash });
        if (liveBlockCache.size > 40) {
          const oldestKey = liveBlockCache.keys().next().value;
          liveBlockCache.delete(oldestKey);
        }

        blocks.push(formatted);
        curHash = parentHash;
      }

      res.status(200).json({
        blueScore: Number(dag.virtual_daa_score || (blocks[0] && blocks[0].blueScore) || 0),
        mempool: Number(info.mempool_size || 0),
        blocks,
      });
      return;
    }

    // JGI: GET /appConfig
    if (parts[0] === "appConfig") {
      res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
      const infoResp = await wrpcCall("GetInfo");
      const info = (infoResp && infoResp.GetInfo) || {};
      res.status(200).json({
        jiopadVersion: info.server_version || "0.1.0",
        processingVersion: "wrpc-direct-1.0",
        network: info.network_name || "jio-testnet-10",
        apiVersion: "1.0.0",
      });
      return;
    }

    // JGI: GET /head | /blocksBetweenHeights | /blockDAAScore
    if (parts[0] === "head" || parts[0] === "blocksBetweenHeights" || parts[0] === "blockDAAScore") {
      res.setHeader("Cache-Control", "s-maxage=1, stale-while-revalidate=2");
      const diff =
        parts[0] === "blocksBetweenHeights"
          ? Math.max(1, parseInt((req.query && req.query.endHeight) || "20", 10) - parseInt((req.query && req.query.startHeight) || "0", 10))
          : parseInt((req.query && req.query.heightDifference) || "20", 10);
      const dagResp = await wrpcCall("GetBlockDagInfo");
      const dag = (dagResp && dagResp.GetBlockDagInfo) || {};
      const data = await buildDagWindow(getDagSeeds(dag), diff);
      res.status(200).json(data);
      return;
    }

    // JGI: GET /blockHash
    if (parts[0] === "blockHash") {
      const blockHash = req.query && req.query.blockHash;
      if (!blockHash) {
        res.status(400).json({ error: "missing parameter: blockHash" });
        return;
      }
      res.setHeader("Cache-Control", "s-maxage=10, stale-while-revalidate=30");
      const heightDifference = parseInt((req.query && req.query.heightDifference) || "20", 10);
      const data = await buildDagWindow([hexToBytes(blockHash)], heightDifference);
      res.status(200).json(data);
      return;
    }

    // JGI: GET /blockHashesByIds
    if (parts[0] === "blockHashesByIds") {
      res.status(200).json([]);
      return;
    }

    // GET /info/blockdag
    if (parts[0] === "info" && parts[1] === "blockdag") {
      const r = await wrpcCall("GetBlockDagInfo");
      const d = (r && r.GetBlockDagInfo) || {};
      res.status(200).json({
        networkName: d.network_name || "jio-testnet-10",
        blockCount: String(d.virtual_daa_score || 0),
        headerCount: String(d.virtual_daa_score || 0),
        tipHashes: (d.tip_hashes || []).map(bytesToHex),
        difficulty: d.difficulty_bits || 0,
        pastMedianTime: String(Date.now()),
        virtualParentHashes: (d.tip_hashes || []).map(bytesToHex),
        pruningPointHash: bytesToHex(d.pruning_point_hash),
        virtualDaaScore: String(d.virtual_daa_score || 0),
      });
      return;
    }

    // GET /info/jiopad or /info/jiod
    if (parts[0] === "info" && (parts[1] === "jiopad" || parts[1] === "jiod")) {
      const r = await wrpcCall("GetInfo");
      const i = (r && r.GetInfo) || {};
      res.status(200).json({
        p2pId: i.p2p_id || "jiopad-node",
        mempoolSize: String(i.mempool_size || 0),
        serverVersion: i.server_version || "0.1.0",
        isUtxoIndexed: Boolean(i.is_utxo_indexed),
        isSynced: Boolean(i.is_synced),
        networkName: i.network_name || "jio-testnet-10",
      });
      return;
    }

    // GET /info/coinsupply
    if (parts[0] === "info" && parts[1] === "coinsupply") {
      const r = await wrpcCall("GetCoinSupply");
      const c = (r && r.GetCoinSupply) || {};
      res.status(200).json({
        circulatingSupply: String(c.circulating_sompi || 0),
        maxSupply: String(c.max_sompi || 0),
      });
      return;
    }

    // GET /info/blockreward
    if (parts[0] === "info" && parts[1] === "blockreward") {
      const r = await wrpcCall("GetBlockReward");
      const b = (r && r.GetBlockReward) || {};
      res.status(200).json({
        blockreward: Number(b.block_reward_sompi || 0) / 1e8,
      });
      return;
    }

    // GET /info/halving
    if (parts[0] === "info" && parts[1] === "halving") {
      const r = await wrpcCall("GetHalving");
      const h = (r && r.GetHalving) || {};
      res.status(200).json({
        nextHalvingTimestamp: h.next_halving_timestamp || 0,
        nextHalvingDate: h.next_halving_timestamp
          ? new Date(h.next_halving_timestamp * 1000).toISOString()
          : "",
        nextHalvingAmount: Number(h.next_halving_amount_sompi || 0) / 1e8,
      });
      return;
    }

    // GET /info/fee-estimate
    if (parts[0] === "info" && parts[1] === "fee-estimate") {
      const r = await wrpcCall("GetFeeEstimate");
      const est = (r && r.GetFeeEstimate && r.GetFeeEstimate.estimate) || {};
      const pb = est.priorityBucket || est.priority_bucket || { feerate: 1, estimatedSeconds: 1 };
      const nb = est.normalBuckets || est.normal_buckets || [{ feerate: 1, estimatedSeconds: 2 }];
      const lb = est.lowBuckets || est.low_buckets || [{ feerate: 1, estimatedSeconds: 5 }];
      res.status(200).json({
        priorityBucket: {
          feerate: Number(pb.feerate || 1),
          estimatedSeconds: Number(pb.estimatedSeconds || pb.estimated_seconds || 1),
        },
        normalBuckets: nb.map((b) => ({
          feerate: Number(b.feerate || 1),
          estimatedSeconds: Number(b.estimatedSeconds || b.estimated_seconds || 2),
        })),
        lowBuckets: lb.map((b) => ({
          feerate: Number(b.feerate || 1),
          estimatedSeconds: Number(b.estimatedSeconds || b.estimated_seconds || 5),
        })),
      });
      return;
    }

    // GET /info/hashrate & /info/hashrate/max & /info/market-data
    if (parts[0] === "info" && parts[1] === "hashrate" && parts[2] === "max") {
      const dagResp = await wrpcCall("GetBlockDagInfo").catch(() => null);
      const dag = (dagResp && dagResp.GetBlockDagInfo) || {};
      const sink = dag.sink || (dag.tip_hashes && dag.tip_hashes[0]);
      let ts = Date.now();
      if (sink) {
        const br = await wrpcCall({ GetBlock: { hash: sink, include_transactions: false } }).catch(() => null);
        if (br && br.GetBlock && br.GetBlock.block && br.GetBlock.block.header) {
          ts = Number(br.GetBlock.block.header.timestamp || ts);
        }
      }
      res.status(200).json({
        hashrate: 0.000001,
        blockheader: { timestamp: ts },
      });
      return;
    }
    if (parts[0] === "info" && parts[1] === "hashrate") {
      res.status(200).json({ hashrate: 0.000001 });
      return;
    }
    if (parts[0] === "info" && parts[1] === "market-data") {
      res.status(200).json({ price: 0, marketCap: 0 });
      return;
    }

    // GET /blocks/:hash
    if (parts[0] === "blocks" && parts[1]) {
      const r = await wrpcCall({
        GetBlock: { hash: hexToBytes(parts[1]), include_transactions: true },
      });
      const blk = r && r.GetBlock && r.GetBlock.block;
      if (!blk) {
        res.status(404).json({ error: "Block not found" });
        return;
      }
      res.status(200).json(formatBlock(blk));
      return;
    }

    // POST /transactions/search
    if (parts[0] === "transactions" && parts[1] === "search" && req.method === "POST") {
      const ids = (req.body && req.body.transactionIds) || [];
      const results = await Promise.all(
        ids.slice(0, 20).map(async (id) => {
          const r = await wrpcCall({ GetTransaction: { transaction_id: hexToBytes(id) } }).catch(() => null);
          return r && r.GetTransaction && r.GetTransaction.transaction
            ? formatTx(r.GetTransaction.transaction)
            : null;
        })
      );
      res.status(200).json(results.filter(Boolean));
      return;
    }

    // GET /transactions/:id
    if (parts[0] === "transactions" && parts[1]) {
      const r = await wrpcCall({
        GetTransaction: { transaction_id: hexToBytes(parts[1]) },
      });
      const tx = r && r.GetTransaction && r.GetTransaction.transaction;
      if (!tx) {
        res.status(404).json({ error: "Transaction not found" });
        return;
      }
      res.status(200).json(formatTx(tx));
      return;
    }

    // GET /addresses/:addr/...
    if (parts[0] === "addresses" && parts[1]) {
      const addr = decodeURIComponent(parts[1]);
      const sub = parts[2];
      if (sub === "balance") {
        const r = await wrpcCall({ GetBalancesByAddresses: { addresses: [addr] } });
        const entries = (r && r.GetBalancesByAddresses && r.GetBalancesByAddresses.entries) || [];
        res.status(200).json({ address: addr, balance: entries[0] ? entries[0].balance : 0 });
        return;
      }
      if (sub === "utxos") {
        const r = await wrpcCall({ GetUtxosByAddresses: { addresses: [addr] } });
        const entries = (r && r.GetUtxosByAddresses && r.GetUtxosByAddresses.entries) || [];
        res.status(200).json(entries);
        return;
      }
      if (sub === "transactions-count") {
        const r = await wrpcCall({
          GetTransactionsByAddresses: { addresses: [addr], limit: 1, offset: 0 },
        });
        const total = (r && r.GetTransactionsByAddresses && r.GetTransactionsByAddresses.total_count) || 0;
        res.status(200).json({ total });
        return;
      }
      if (sub === "full-transactions") {
        const limit = parseInt((req.query && req.query.limit) || "20", 10);
        const offset = parseInt((req.query && req.query.offset) || "0", 10);
        const r = await wrpcCall({
          GetTransactionsByAddresses: { addresses: [addr], limit, offset },
        });
        const entries = (r && r.GetTransactionsByAddresses && r.GetTransactionsByAddresses.entries) || [];
        res.status(200).json(entries.map(formatTx));
        return;
      }
      if (sub === "name") {
        res.status(200).json({ address: addr, name: null });
        return;
      }
    }

    res.status(404).json({ error: `Not found: ${urlPath}` });
  } catch (err) {
    res.status(502).json({ error: String(err.message || err) });
  }
};
