const net = require("net");

const RPC_HOST = process.env.JIOPAD_RPC_HOST || "82.67.67.39";
const RPC_PORT = parseInt(process.env.JIOPAD_RPC_PORT || "17110", 10);
const dagBlockCache = new Map();

function bitsToDifficulty(bits) {
  const b = Number(bits || 0);
  if (!b) return 1;
  const exp = (b >>> 24) & 0xff;
  const mant = b & 0x00ffffff;
  if (!mant) return 1;
  // Relative to genesis bits 0x207fffff (exp=32, mant=0x7fffff)
  const baseExp = 32;
  const baseMant = 0x7fffff;
  const diff = (baseMant / mant) * Math.pow(256, baseExp - exp);
  return Number.isFinite(diff) && diff > 0 ? Math.max(1, Number(diff.toFixed(4))) : 1;
}

function bytesToHex(arr) {
  if (!Array.isArray(arr)) return String(arr || "");
  return Buffer.from(arr).toString("hex");
}

function hexToBytes(hex) {
  const clean = String(hex).trim().toLowerCase().replace(/^0x/, "");
  if (clean.length !== 64) {
    throw new Error("Invalid 32-byte hex hash");
  }
  return Array.from(Buffer.from(clean, "hex"));
}

function wrpcCall(payload, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("wRPC timeout"));
    }, timeoutMs);

    let rx = Buffer.alloc(0);
    let expectedLen = null;

    socket.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    socket.on("data", (chunk) => {
      rx = Buffer.concat([rx, chunk]);
      if (expectedLen === null && rx.length >= 4) {
        expectedLen = rx.readUInt32LE(0);
      }
      if (expectedLen !== null && rx.length >= 4 + expectedLen) {
        clearTimeout(timer);
        const body = rx.subarray(4, 4 + expectedLen).toString("utf8");
        socket.end();
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          reject(e);
        }
      }
    });

    socket.connect(RPC_PORT, RPC_HOST, () => {
      const data = Buffer.from(JSON.stringify(payload), "utf8");
      const frame = Buffer.allocUnsafe(4 + data.length);
      frame.writeUInt32LE(data.length, 0);
      data.copy(frame, 4);
      socket.write(frame);
    });
  });
}

function formatBlockTx(tx) {
  if (!tx) return null;
  const txId = bytesToHex(tx.id);
  return {
    version: tx.version || 0,
    inputs: (tx.inputs || []).map((inp) => ({
      previousOutpoint: {
        transactionId: bytesToHex(inp.previousOutpoint && inp.previousOutpoint.transactionId),
        index: Number((inp.previousOutpoint && inp.previousOutpoint.index) || 0),
      },
      signatureScript: bytesToHex(inp.signatureScript),
      sigOpCount: Number(inp.sigOpCount || 0),
    })),
    outputs: (tx.outputs || []).map((out) => ({
      amount: String(out.value || 0),
      scriptPublicKey: {
        version: (out.scriptPublicKey && out.scriptPublicKey.version) || 0,
        scriptPublicKey: bytesToHex(out.scriptPublicKey && out.scriptPublicKey.script),
      },
      verboseData: {
        scriptPublicKeyType: "pubkey",
        scriptPublicKeyAddress:
          bytesToHex(out.scriptPublicKey && out.scriptPublicKey.script).slice(0, 42) || "",
      },
    })),
    lockTime: String(tx.lockTime || 0),
    subnetworkId: bytesToHex(tx.subnetworkId),
    gas: String(tx.gas || 0),
    payload: bytesToHex(tx.payload),
    verboseData: {
      transactionId: txId,
      hash: txId,
    },
  };
}

function formatBlock(blk) {
  if (!blk || !blk.header) return null;
  const h = blk.header;
  const parents =
    Array.isArray(h.parentsByLevel) && h.parentsByLevel[0]
      ? h.parentsByLevel[0].map(bytesToHex)
      : [];
  const txs = (blk.transactions || []).map(formatBlockTx);
  return {
    header: {
      version: h.version,
      hashMerkleRoot: bytesToHex(h.hashMerkleRoot),
      acceptedIdMerkleRoot: bytesToHex(h.acceptedIdMerkleRoot),
      utxoCommitment: bytesToHex(h.utxoCommitment),
      timestamp: String(h.timestamp || 0),
      bits: h.bits,
      nonce: String(h.nonce || 0),
      daaScore: String(h.daaScore || 0),
      blueWork: String(h.blueWork || 0),
      blueScore: String(h.blueScore || 0),
      pruningPoint: bytesToHex(h.pruningPoint),
      parents: [{ parentHashes: parents }],
    },
    transactions: txs,
    verboseData: {
      hash: bytesToHex(h.hash),
      difficulty: bitsToDifficulty(h.bits),
      selectedParentHash: parents[0] || "",
      transactionIds: txs.map((t) => t.verboseData.transactionId),
      blueScore: String(h.blueScore || 0),
      isChainBlock: true,
    },
    extra: {
      color: "blue",
      minerAddress:
        (txs[0] && txs[0].outputs && txs[0].outputs[0] && txs[0].outputs[0].verboseData.scriptPublicKeyAddress) ||
        "jiopad-miner",
      minerInfo: "jiopad-node",
    },
  };
}

function formatTx(tx, extraMeta = {}) {
  if (!tx) return null;
  return {
    subnetwork_id: bytesToHex(tx.subnetworkId),
    transaction_id: bytesToHex(tx.id),
    hash: bytesToHex(tx.id),
    mass: String(tx.mass || 0),
    payload: bytesToHex(tx.payload) || "",
    block_hash: extraMeta.block_hash || [],
    block_time: extraMeta.block_time || tx.blockTime || Date.now(),
    is_accepted: true,
    accepting_block_hash: extraMeta.accepting_block_hash || "",
    accepting_block_blue_score: extraMeta.accepting_block_blue_score ?? 0,
    inputs: (tx.inputs || []).map((inp) => ({
      previous_outpoint_hash: bytesToHex(inp.previousOutpoint && inp.previousOutpoint.transactionId),
      previous_outpoint_index: String((inp.previousOutpoint && inp.previousOutpoint.index) || 0),
      signature_script: bytesToHex(inp.signatureScript),
      sig_op_count: String(inp.sigOpCount || 0),
    })),
    outputs: (tx.outputs || []).map((out, idx) => ({
      index: idx,
      amount: Number(out.value || 0),
      script_public_key: bytesToHex(out.scriptPublicKey && out.scriptPublicKey.script),
      script_public_key_address: "",
      script_public_key_type: "pubkey",
    })),
  };
}

async function fetchDagBlock(hashBytes) {
  const hex = bytesToHex(hashBytes);
  const cached = dagBlockCache.get(hex);
  if (cached) return cached;
  const resp = await wrpcCall({
    GetBlock: { hash: hashBytes, include_transactions: false },
  });
  const blk = resp && resp.GetBlock ? resp.GetBlock.block : null;
  if (blk && blk.header) {
    dagBlockCache.set(hex, blk);
    if (dagBlockCache.size > 200) {
      dagBlockCache.delete(dagBlockCache.keys().next().value);
    }
  }
  return blk;
}

async function buildDagWindow(seedHashesBytes, maxLevels) {
  const levels = Math.max(1, Math.min(maxLevels || 20, 40));
  const maxBlocks = Math.min(levels * 3, 60);
  const visited = new Map();
  const queue = [...seedHashesBytes];

  while (queue.length > 0 && visited.size < maxBlocks) {
    const batch = queue.splice(0, 6);
    const results = await Promise.all(
      batch.map((hb) => fetchDagBlock(hb).catch(() => null))
    );
    for (const blk of results) {
      if (!blk || !blk.header) continue;
      const hashHex = bytesToHex(blk.header.hash);
      if (visited.has(hashHex)) continue;
      visited.set(hashHex, blk);
      const directParents =
        Array.isArray(blk.header.parentsByLevel) && blk.header.parentsByLevel[0]
          ? blk.header.parentsByLevel[0]
          : [];
      for (const p of directParents) {
        const pHex = bytesToHex(p);
        if (!visited.has(pHex)) {
          queue.push(p);
        }
      }
    }
  }

  const rawBlocks = Array.from(visited.values()).sort((a, b) => {
    const ba = Number(a.header.blueScore || 0);
    const bb = Number(b.header.blueScore || 0);
    if (ba !== bb) return ba - bb;
    return bytesToHex(a.header.hash).localeCompare(bytesToHex(b.header.hash));
  });

  const hashToId = new Map();
  rawBlocks.forEach((blk, idx) => {
    hashToId.set(bytesToHex(blk.header.hash), idx + 1);
  });

  const vspcSet = new Set();
  let curHex = seedHashesBytes.length > 0 ? bytesToHex(seedHashesBytes[0]) : null;
  while (curHex && visited.has(curHex) && !vspcSet.has(curHex)) {
    vspcSet.add(curHex);
    const blk = visited.get(curHex);
    const p0 =
      Array.isArray(blk.header.parentsByLevel) &&
      blk.header.parentsByLevel[0] &&
      blk.header.parentsByLevel[0][0]
        ? bytesToHex(blk.header.parentsByLevel[0][0])
        : null;
    curHex = p0;
  }

  const heightGroupCounts = new Map();
  const blockHeightGroupIndex = new Map();
  for (const blk of rawBlocks) {
    const h = Number(blk.header.blueScore || 0);
    const idx = heightGroupCounts.get(h) || 0;
    blockHeightGroupIndex.set(bytesToHex(blk.header.hash), idx);
    heightGroupCounts.set(h, idx + 1);
  }

  const blocks = rawBlocks.map((blk) => {
    const hashHex = bytesToHex(blk.header.hash);
    const id = hashToId.get(hashHex);
    const height = Number(blk.header.blueScore || 0);
    const directParents =
      Array.isArray(blk.header.parentsByLevel) && blk.header.parentsByLevel[0]
        ? blk.header.parentsByLevel[0]
        : [];
    const parentIds = directParents
      .map((p) => hashToId.get(bytesToHex(p)))
      .filter((pid) => pid !== undefined);
    const selectedParentId = parentIds.length > 0 ? parentIds[0] : null;
    const isVspc = vspcSet.has(hashHex);

    return {
      id,
      blockHash: hashHex,
      timestamp: Number(blk.header.timestamp || 0),
      parentIds,
      height,
      daaScore: Number(blk.header.daaScore || 0),
      heightGroupIndex: blockHeightGroupIndex.get(hashHex) || 0,
      selectedParentId,
      color: isVspc ? "blue" : "gray",
      isInVirtualSelectedParentChain: isVspc,
      mergeSetRedIds: [],
      mergeSetBlueIds: parentIds,
    };
  });

  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const edges = [];
  for (const b of blocks) {
    for (const pid of b.parentIds) {
      const p = blockById.get(pid);
      if (!p) continue;
      edges.push({
        fromBlockId: b.id,
        toBlockId: p.id,
        fromHeight: b.height,
        toHeight: p.height,
        fromHeightGroupIndex: b.heightGroupIndex,
        toHeightGroupIndex: p.heightGroupIndex,
      });
    }
  }

  const heightGroups = Array.from(heightGroupCounts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([height, size]) => ({ height, size }));

  return { blocks, edges, heightGroups };
}

module.exports = {
  wrpcCall,
  bytesToHex,
  hexToBytes,
  bitsToDifficulty,
  formatBlock,
  formatTx,
  buildDagWindow,
};
