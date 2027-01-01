const { wrpcCall, bytesToHex, hexToBytes, bitsToDifficulty, scriptToAddress, formatBlock, formatTx, buildDagWindow } = require("./_rpc");

const isZeroHash = (h) => !h || /^0+$/.test(bytesToHex(h));

function getDagField(dag) {
  const tipHashes = dag.tip_hashes || dag.tipHashes || [];
  const pruningPointHash = dag.pruning_point_hash || dag.pruningPointHash;
  const sink = dag.sink;
  const virtualDaaScore = dag.virtual_daa_score ?? dag.virtualDaaScore ?? 0;
  const difficultyBits = dag.difficulty_bits ?? dag.difficultyBits ?? 0;
  const networkName = dag.network_name || dag.networkName || "jio-testnet-10";
  return { tipHashes, pruningPointHash, sink, virtualDaaScore, difficultyBits, networkName };
}

function getInfoField(info) {
  return {
    p2pId: info.p2p_id || info.p2pId || "jiopad-node",
    mempoolSize: Number(info.mempool_size ?? info.mempoolSize ?? 0),
    serverVersion: info.server_version || info.serverVersion || "0.1.0",
    isUtxoIndexed: Boolean(info.is_utxo_indexed ?? info.isUtxoIndexed),
    isSynced: Boolean(info.is_synced ?? info.isSynced),
    networkName: info.network_name || info.networkName || "jio-testnet-10",
  };
}

function getDagSeeds(dag) {
  const { sink, tipHashes, pruningPointHash } = getDagField(dag);
  const seeds = [];
  if (!isZeroHash(sink)) seeds.push(sink);
  if (Array.isArray(tipHashes)) {
    for (const t of tipHashes) {
      if (!isZeroHash(t)) seeds.push(t);
    }
  }
  if (seeds.length === 0 && !isZeroHash(pruningPointHash)) {
    seeds.push(pruningPointHash);
  }
  return seeds;
}

// In-memory block cache for warm serverless invocations so /api/live only fetches new blocks.
const liveBlockCache = new Map();
let cachedDagInfo = { ts: 0, promise: null };

function getCachedBlockDagInfo() {
  const now = Date.now();
  if (cachedDagInfo.promise && now - cachedDagInfo.ts < 400) {
    return cachedDagInfo.promise;
  }
  const promise = wrpcCall("GetBlockDagInfo").catch((err) => {
    cachedDagInfo = { ts: 0, promise: null };
    throw err;
  });
  cachedDagInfo = { ts: now, promise };
  return promise;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    req.headers["access-control-request-headers"] || "Content-Type, Cache-Control, Pragma"
  );
  if (req.method === "OPTIONS") {
    res.status(200).end();
    return;
  }

  const urlPath = (req.url || "/").split("?")[0].replace(/^\/api/, "") || "/";
  const parts = urlPath.split("/").filter(Boolean);

  try {
    // GET /live (polling endpoint for latest blocks, txs, blueScore, mempool, and real-time dashboard metrics)
    if (parts[0] === "live") {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      const [dagResp, infoResp, supplyResp, rewardResp, feeResp, peerResp] = await Promise.all([
        wrpcCall("GetBlockDagInfo"),
        wrpcCall("GetInfo"),
        wrpcCall("GetCoinSupply").catch(() => null),
        wrpcCall("GetBlockReward").catch(() => null),
        wrpcCall("GetFeeEstimate").catch(() => null),
        wrpcCall("GetPeerInfo").catch(() => null),
      ]);
      const dag = (dagResp && dagResp.GetBlockDagInfo) || {};
      const dagNorm = getDagField(dag);
      const info = getInfoField((infoResp && infoResp.GetInfo) || {});
      const supply = (supplyResp && supplyResp.GetCoinSupply) || {};
      const reward = (rewardResp && rewardResp.GetBlockReward) || {};
      const est = (feeResp && feeResp.GetFeeEstimate && feeResp.GetFeeEstimate.estimate) || {};
      const peers = (peerResp && peerResp.GetPeerInfo && peerResp.GetPeerInfo.peers) || [];
      const blocks = [];
      let tipDifficulty = bitsToDifficulty(dagNorm.difficultyBits);
      let curHash = !isZeroHash(dagNorm.sink)
        ? dagNorm.sink
        : (!isZeroHash(dagNorm.tipHashes[0]) ? dagNorm.tipHashes[0] : dagNorm.pruningPointHash);
      const seen = new Set();

      for (let i = 0; i < 12 && curHash; i++) {
        const hex = bytesToHex(curHash);
        if (seen.has(hex)) break;
        seen.add(hex);

        const cached = liveBlockCache.get(hex);
        if (cached) {
          if (i === 0 && cached.difficulty) tipDifficulty = cached.difficulty;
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
        const blkDiff = h.bits ? bitsToDifficulty(h.bits) : tipDifficulty;
        if (i === 0 && h.bits) tipDifficulty = blkDiff;
        const txs = (blk.transactions || []).map((t) => ({
          txId: bytesToHex(t.id),
          outputs: (t.outputs || []).map((out) => [
            scriptToAddress(out.scriptPublicKey && out.scriptPublicKey.script) || "coinbase",
            Number(out.value || 0),
          ]),
        }));
        const formatted = {
          block_hash: hex,
          timestamp: Number(h.timestamp || 0),
          blueScore: Number(h.blueScore ?? h.blue_score ?? h.daaScore ?? h.daa_score ?? 0),
          txCount: txs.length,
          txs,
        };
        const parentsByLevel = h.parentsByLevel || h.parents_by_level;
        const parentHash =
          Array.isArray(parentsByLevel) && parentsByLevel[0] && parentsByLevel[0][0]
            ? parentsByLevel[0][0]
            : null;

        liveBlockCache.set(hex, { block: formatted, parentHash, difficulty: blkDiff });
        if (liveBlockCache.size > 40) {
          const oldestKey = liveBlockCache.keys().next().value;
          liveBlockCache.delete(oldestKey);
        }

        blocks.push(formatted);
        curHash = parentHash;
      }

      const virtualDaaScore = Number(dagNorm.virtualDaaScore || (blocks[0] && blocks[0].blueScore) || 0);
      const estHashrate = virtualDaaScore > 0 ? Math.max(1, tipDifficulty * 2) : 0;
      const pb = est.priorityBucket || est.priority_bucket || { feerate: 1 };
      const nb = est.normalBuckets || est.normal_buckets || [{ feerate: 1 }];
      const circulatingSompi = supply.circulating_sompi ?? supply.circulatingSompi ?? 0;
      const blockRewardSompi = reward.block_reward_sompi ?? reward.blockRewardSompi ?? 0;

      res.status(200).json({
        blueScore: virtualDaaScore,
        mempool: info.mempoolSize,
        blocks,
        metrics: {
          virtualDaaScore: String(virtualDaaScore),
          difficulty: tipDifficulty,
          hashrate: estHashrate,
          circulatingSupply: String(circulatingSompi),
          blockReward: Number(blockRewardSompi) / 1e8,
          feerateNormal: Number((nb[0] && nb[0].feerate) || 1),
          feeratePriority: Number(pb.feerate || 1),
          peerCount: peers.length,
          isSynced: info.isSynced,
          isUtxoIndexed: info.isUtxoIndexed,
          serverVersion: info.serverVersion,
          networkName: info.networkName || dagNorm.networkName,
          updatedAt: Date.now(),
        },
      });
      return;
    }

    // JGI: GET /appConfig
    if (parts[0] === "appConfig") {
      res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
      const infoResp = await wrpcCall("GetInfo");
      const info = getInfoField((infoResp && infoResp.GetInfo) || {});
      res.status(200).json({
        jiopadVersion: info.serverVersion,
        processingVersion: "wrpc-direct-1.0",
        network: info.networkName,
        apiVersion: "1.0.0",
      });
      return;
    }

    // JGI: GET /head | /blocksBetweenHeights | /blockDAAScore
    if (parts[0] === "head" || parts[0] === "blocksBetweenHeights" || parts[0] === "blockDAAScore") {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      const diff =
        parts[0] === "blocksBetweenHeights"
          ? Math.max(1, parseInt((req.query && req.query.endHeight) || "20", 10) - parseInt((req.query && req.query.startHeight) || "0", 10))
          : parseInt((req.query && req.query.heightDifference) || "20", 10);
      const dagResp = await getCachedBlockDagInfo();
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
      const d = getDagField((r && r.GetBlockDagInfo) || {});
      const sinkHash = !isZeroHash(d.sink)
        ? d.sink
        : (!isZeroHash(d.tipHashes[0]) ? d.tipHashes[0] : d.pruningPointHash);
      let difficulty = bitsToDifficulty(d.difficultyBits);
      if ((!d.difficultyBits || d.difficultyBits === 0) && sinkHash) {
        const br = await wrpcCall({ GetBlock: { hash: sinkHash, include_transactions: false } }).catch(() => null);
        const bits = br && br.GetBlock && br.GetBlock.block && br.GetBlock.block.header && br.GetBlock.block.header.bits;
        if (bits) difficulty = bitsToDifficulty(bits);
      }
      res.status(200).json({
        networkName: d.networkName,
        blockCount: String(d.virtualDaaScore),
        headerCount: String(d.virtualDaaScore),
        tipHashes: d.tipHashes.map(bytesToHex),
        sink: bytesToHex(d.sink),
        difficulty,
        pastMedianTime: String(Date.now()),
        virtualParentHashes: d.tipHashes.map(bytesToHex),
        pruningPointHash: bytesToHex(d.pruningPointHash),
        virtualDaaScore: String(d.virtualDaaScore),
      });
      return;
    }

    // GET /info/jiopad or /info/jiod
    if (parts[0] === "info" && (parts[1] === "jiopad" || parts[1] === "jiod")) {
      const [r, peerResp] = await Promise.all([
        wrpcCall("GetInfo"),
        wrpcCall("GetPeerInfo").catch(() => null),
      ]);
      const i = getInfoField((r && r.GetInfo) || {});
      const peers = (peerResp && peerResp.GetPeerInfo && peerResp.GetPeerInfo.peers) || [];
      res.status(200).json({
        p2pId: i.p2pId,
        mempoolSize: String(i.mempoolSize),
        serverVersion: i.serverVersion,
        isUtxoIndexed: i.isUtxoIndexed,
        isSynced: i.isSynced,
        networkName: i.networkName,
        peerCount: peers.length,
      });
      return;
    }

    // GET /info/peers
    if (parts[0] === "info" && parts[1] === "peers") {
      const r = await wrpcCall("GetPeerInfo").catch(() => null);
      const rawPeers = (r && r.GetPeerInfo && r.GetPeerInfo.peers) || [];
      const peers = rawPeers.map((p) => ({
        id: bytesToHex(p.id),
        address: p.address || "",
        isOutbound: Boolean(p.is_outbound),
        userAgent: p.user_agent || "",
        timeOffset: Number(p.time_offset || 0),
        lastPingDuration: Number(p.last_ping_duration || 0),
        isIbdPeer: Boolean(p.is_ibd_peer),
        timeConnected: Number(p.time_connected || 0),
      }));
      res.status(200).json({ count: peers.length, peers });
      return;
    }

    // GET /info/mempool
    if (parts[0] === "info" && parts[1] === "mempool") {
      const r = await wrpcCall({
        GetMempoolEntries: { include_orphan_pool: true, filter_transaction_pool: false },
      }).catch(() => null);
      const entries = (r && r.GetMempoolEntries && r.GetMempoolEntries.entries) || [];
      res.status(200).json({
        count: entries.length,
        entries: entries.slice(0, 50).map((e) => ({
          fee: Number(e.fee || 0),
          isOrphan: Boolean(e.is_orphan),
          transaction: formatTx(e.transaction),
        })),
      });
      return;
    }

    // GET /info/coinsupply
    if (parts[0] === "info" && parts[1] === "coinsupply") {
      const r = await wrpcCall("GetCoinSupply");
      const c = (r && r.GetCoinSupply) || {};
      res.status(200).json({
        circulatingSupply: String(c.circulating_sompi ?? c.circulatingSompi ?? 0),
        maxSupply: String(c.max_sompi ?? c.maxSompi ?? 0),
      });
      return;
    }

    // GET /info/blockreward
    if (parts[0] === "info" && parts[1] === "blockreward") {
      const r = await wrpcCall("GetBlockReward");
      const b = (r && r.GetBlockReward) || {};
      res.status(200).json({
        blockreward: Number(b.block_reward_sompi ?? b.blockRewardSompi ?? 0) / 1e8,
      });
      return;
    }

    // GET /info/halving
    if (parts[0] === "info" && parts[1] === "halving") {
      const r = await wrpcCall("GetHalving");
      const h = (r && r.GetHalving) || {};
      const nextTs = h.next_halving_timestamp ?? h.nextHalvingTimestamp ?? 0;
      const nextAmt = h.next_halving_amount_sompi ?? h.nextHalvingAmountSompi ?? 0;
      res.status(200).json({
        nextHalvingTimestamp: nextTs,
        nextHalvingDate: nextTs ? new Date(nextTs * 1000).toISOString() : "",
        nextHalvingAmount: Number(nextAmt) / 1e8,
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
    if (parts[0] === "info" && parts[1] === "hashrate") {
      const dagResp = await wrpcCall("GetBlockDagInfo").catch(() => null);
      const dag = getDagField((dagResp && dagResp.GetBlockDagInfo) || {});
      const sink = !isZeroHash(dag.sink)
        ? dag.sink
        : (!isZeroHash(dag.tipHashes[0]) ? dag.tipHashes[0] : dag.pruningPointHash);
      let ts = Date.now();
      let difficulty = bitsToDifficulty(dag.difficultyBits);
      if (sink) {
        const br = await wrpcCall({ GetBlock: { hash: sink, include_transactions: false } }).catch(() => null);
        const hdr = br && br.GetBlock && br.GetBlock.block && br.GetBlock.block.header;
        if (hdr) {
          ts = Number(hdr.timestamp || ts);
          if (hdr.bits) difficulty = bitsToDifficulty(hdr.bits);
        }
      }
      // Estimate H/s from difficulty (1 diff unit ≈ 2 H/s at 1 BPS genesis)
      const estHashrate = Number(dag.virtualDaaScore || 0) > 0 ? Math.max(1, difficulty * 2) : 0;
      if (parts[2] === "max") {
        res.status(200).json({
          hashrate: estHashrate,
          blockheader: { timestamp: ts },
        });
      } else {
        res.status(200).json({ hashrate: estHashrate });
      }
      return;
    }
    if (parts[0] === "info" && parts[1] === "market-data") {
      res.status(200).json({ price: 0, marketCap: 0 });
      return;
    }

    // GET /blockByDaaScore/:score
    if (parts[0] === "blockByDaaScore" && parts[1]) {
      const targetScore = Number(parts[1]);
      const dagResp = await getCachedBlockDagInfo();
      const dag = getDagField((dagResp && dagResp.GetBlockDagInfo) || {});
      let curHash = !isZeroHash(dag.sink)
        ? dag.sink
        : (!isZeroHash(dag.tipHashes[0]) ? dag.tipHashes[0] : dag.pruningPointHash);
      const seen = new Set();
      for (let i = 0; i < 100 && curHash; i++) {
        const hex = bytesToHex(curHash);
        if (seen.has(hex)) break;
        seen.add(hex);
        const br = await wrpcCall({ GetBlock: { hash: curHash, include_transactions: false } }).catch(() => null);
        const blk = br && br.GetBlock && br.GetBlock.block;
        if (!blk || !blk.header) break;
        const score = Number(blk.header.daaScore || 0);
        if (score === targetScore) {
          res.status(200).json({ hash: hex, daaScore: score });
          return;
        }
        if (score < targetScore) break;
        curHash =
          Array.isArray(blk.header.parentsByLevel) && blk.header.parentsByLevel[0] && blk.header.parentsByLevel[0][0]
            ? blk.header.parentsByLevel[0][0]
            : null;
      }
      res.status(404).json({ detail: "Block not found", error: "Block not found" });
      return;
    }

    // GET /blocks (paginated A-to-Z block history)
    if (parts[0] === "blocks" && !parts[1]) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      const limit = Math.max(1, Math.min(parseInt((req.query && req.query.limit) || "25", 10), 50));
      const beforeHex = (req.query && req.query.before) || "";
      const dagResp = await getCachedBlockDagInfo();
      const dagNorm = getDagField((dagResp && dagResp.GetBlockDagInfo) || {});
      let curHash = beforeHex
        ? hexToBytes(beforeHex)
        : (!isZeroHash(dagNorm.sink)
          ? dagNorm.sink
          : (!isZeroHash(dagNorm.tipHashes[0]) ? dagNorm.tipHashes[0] : dagNorm.pruningPointHash));

      const blocks = [];
      const seen = new Set();
      let nextBefore = null;

      for (let i = 0; i < limit && curHash; i++) {
        const hex = bytesToHex(curHash);
        if (seen.has(hex)) break;
        seen.add(hex);

        const br = await wrpcCall({
          GetBlock: { hash: curHash, include_transactions: true },
        }).catch(() => null);
        const blk = br && br.GetBlock && br.GetBlock.block;
        if (!blk || !blk.header) break;
        const h = blk.header;
        const parentsByLevel = h.parentsByLevel || h.parents_by_level;
        const parentHashBytes =
          Array.isArray(parentsByLevel) && parentsByLevel[0] && parentsByLevel[0][0]
            ? parentsByLevel[0][0]
            : null;
        const txs = blk.transactions || [];
        const cbOut = txs[0] && txs[0].outputs && txs[0].outputs[0];
        const minerAddress = cbOut
          ? scriptToAddress(cbOut.scriptPublicKey && cbOut.scriptPublicKey.script)
          : "";

        blocks.push({
          block_hash: hex,
          blueScore: Number(h.blueScore ?? h.blue_score ?? 0),
          daaScore: Number(h.daaScore ?? h.daa_score ?? 0),
          timestamp: Number(h.timestamp || 0),
          txCount: txs.length,
          difficulty: bitsToDifficulty(h.bits),
          minerAddress: minerAddress || "jiopad-miner",
        });

        curHash = parentHashBytes;
        nextBefore = parentHashBytes && !isZeroHash(parentHashBytes) ? bytesToHex(parentHashBytes) : null;
      }

      res.status(200).json({
        blocks,
        nextBefore,
        virtualDaaScore: String(dagNorm.virtualDaaScore || 0),
      });
      return;
    }

    // GET /blocks/:hash
    if (parts[0] === "blocks" && parts[1]) {
      const r = await wrpcCall({
        GetBlock: { hash: hexToBytes(parts[1]), include_transactions: true },
      });
      const blk = r && r.GetBlock && r.GetBlock.block;
      if (!blk) {
        res.status(404).json({ detail: "Block not found", error: "Block not found" });
        return;
      }
      res.status(200).json(formatBlock(blk));
      return;
    }

    // GET /transactions (paginated A-to-Z transaction history across blocks)
    if (parts[0] === "transactions" && !parts[1]) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      const limit = Math.max(1, Math.min(parseInt((req.query && req.query.limit) || "25", 10), 60));
      const beforeHex = (req.query && req.query.before) || "";
      const dagResp = await getCachedBlockDagInfo();
      const dagNorm = getDagField((dagResp && dagResp.GetBlockDagInfo) || {});
      let curHash = beforeHex
        ? hexToBytes(beforeHex)
        : (!isZeroHash(dagNorm.sink)
          ? dagNorm.sink
          : (!isZeroHash(dagNorm.tipHashes[0]) ? dagNorm.tipHashes[0] : dagNorm.pruningPointHash));

      const transactions = [];
      const seen = new Set();
      let nextBefore = null;

      for (let i = 0; i < 40 && curHash && transactions.length < limit; i++) {
        const hex = bytesToHex(curHash);
        if (seen.has(hex)) break;
        seen.add(hex);

        const br = await wrpcCall({
          GetBlock: { hash: curHash, include_transactions: true },
        }).catch(() => null);
        const blk = br && br.GetBlock && br.GetBlock.block;
        if (!blk || !blk.header) break;
        const h = blk.header;
        const parentsByLevel = h.parentsByLevel || h.parents_by_level;
        const parentHashBytes =
          Array.isArray(parentsByLevel) && parentsByLevel[0] && parentsByLevel[0][0]
            ? parentsByLevel[0][0]
            : null;
        const blueScore = Number(h.blueScore ?? h.blue_score ?? 0);
        const blockTime = Number(h.timestamp || 0);

        for (let idx = 0; idx < (blk.transactions || []).length; idx++) {
          const tx = blk.transactions[idx];
          const txId = bytesToHex(tx.id);
          const outputs = (tx.outputs || []).map((out) => ({
            address: scriptToAddress(out.scriptPublicKey && out.scriptPublicKey.script) || "coinbase",
            amount: Number(out.value || 0),
          }));
          const totalOutput = outputs.reduce((acc, o) => acc + o.amount, 0);
          transactions.push({
            transaction_id: txId,
            block_hash: hex,
            blueScore,
            block_time: blockTime,
            is_coinbase: idx === 0 && (!tx.inputs || tx.inputs.length === 0),
            inputs_count: (tx.inputs || []).length,
            outputs_count: outputs.length,
            total_output: totalOutput,
            outputs,
          });
          if (transactions.length >= limit) break;
        }

        curHash = parentHashBytes;
        nextBefore = parentHashBytes && !isZeroHash(parentHashBytes) ? bytesToHex(parentHashBytes) : null;
      }

      res.status(200).json({
        transactions,
        nextBefore,
      });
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
      const txIdHex = parts[1].toLowerCase();
      const r = await wrpcCall({
        GetTransaction: { transaction_id: hexToBytes(txIdHex) },
      }).catch(() => null);
      let tx = r && r.GetTransaction && r.GetTransaction.transaction;
      let extraMeta = {};

      if (!tx && req.query && req.query.blockHash) {
        const br = await wrpcCall({
          GetBlock: { hash: hexToBytes(req.query.blockHash), include_transactions: true },
        }).catch(() => null);
        const blk = br && br.GetBlock && br.GetBlock.block;
        if (blk && Array.isArray(blk.transactions)) {
          tx = blk.transactions.find((t) => bytesToHex(t.id).toLowerCase() === txIdHex) || null;
          if (tx && blk.header) {
            extraMeta = {
              block_hash: [bytesToHex(blk.header.hash)],
              block_time: Number(blk.header.timestamp || Date.now()),
              accepting_block_hash: bytesToHex(blk.header.hash),
              accepting_block_blue_score: Number(blk.header.blueScore ?? blk.header.blue_score ?? 0),
            };
          }
        }
      }

      if (!tx) {
        res.status(404).json({ detail: "Transaction not found", error: "Transaction not found" });
        return;
      }
      res.status(200).json(formatTx(tx, extraMeta));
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
        const normalized = entries.map((e) => {
          const ue = e.utxoEntry || e.utxo_entry || {};
          const op = e.outpoint || {};
          return {
            address: e.address || addr,
            outpoint: {
              transactionId: Array.isArray(op.transactionId) ? bytesToHex(op.transactionId) : String(op.transactionId || ""),
              index: Number(op.index || 0),
            },
            utxoEntry: {
              amount: Number(ue.amount || 0),
              blockDaaScore: Number(ue.blockDaaScore ?? ue.block_daa_score ?? 0),
              isCoinbase: Boolean(ue.isCoinbase ?? ue.is_coinbase),
              scriptPublicKey: ue.scriptPublicKey || ue.script_public_key || [],
            },
          };
        });
        res.status(200).json(normalized);
        return;
      }
      if (sub === "transactions-count") {
        const r = await wrpcCall({
          GetTransactionsByAddresses: { addresses: [addr], limit: 1, offset: 0 },
        });
        const total = (r && r.GetTransactionsByAddresses && (r.GetTransactionsByAddresses.total_count ?? r.GetTransactionsByAddresses.totalCount)) || 0;
        res.status(200).json({ total });
        return;
      }
      if (sub === "full-transactions") {
        const limit = Math.max(1, Math.min(parseInt((req.query && req.query.limit) || "20", 10), 50));
        const offset = Math.max(0, parseInt((req.query && req.query.offset) || "0", 10));
        const r = await wrpcCall({
          GetTransactionsByAddresses: { addresses: [addr], limit, offset },
        });
        const entries = (r && r.GetTransactionsByAddresses && r.GetTransactionsByAddresses.entries) || [];
        const hydrated = await Promise.all(
          entries.map(async (entry) => {
            const txIdHex = entry.transaction_id ? bytesToHex(entry.transaction_id) : "";
            let txObj = entry.transaction;
            if (!txObj && entry.transaction_id) {
              const txResp = await wrpcCall({
                GetTransaction: { transaction_id: entry.transaction_id },
              }).catch(() => null);
              txObj = txResp && txResp.GetTransaction ? txResp.GetTransaction.transaction : null;
            }
            if (!txObj) {
              return {
                subnetwork_id: "",
                transaction_id: txIdHex,
                hash: txIdHex,
                mass: "0",
                payload: "",
                block_hash: !isZeroHash(entry.block_hash) ? [bytesToHex(entry.block_hash)] : [],
                block_time: Number(entry.timestamp || 0),
                is_accepted: true,
                accepting_block_hash: !isZeroHash(entry.block_hash) ? bytesToHex(entry.block_hash) : "",
                accepting_block_blue_score: Number(entry.block_daa_score || 0),
                inputs: [],
                outputs: [],
              };
            }
            if (!txObj.id && entry.transaction_id) {
              txObj.id = entry.transaction_id;
            }
            return formatTx(txObj, {
              block_hash: !isZeroHash(entry.block_hash) ? [bytesToHex(entry.block_hash)] : [],
              block_time: Number(entry.timestamp || 0),
              accepting_block_hash: !isZeroHash(entry.block_hash) ? bytesToHex(entry.block_hash) : "",
              accepting_block_blue_score: Number(entry.block_daa_score || 0),
            });
          })
        );
        res.status(200).json(hydrated);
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
