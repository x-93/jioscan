const net = require("net");

const RPC_HOST = process.env.JIOPAD_RPC_HOST || "82.66.199.146";
const RPC_PORT = parseInt(process.env.JIOPAD_RPC_PORT || "37508", 10);
const NETWORK = (process.env.REACT_APP_NETWORK || process.env.JIOPAD_NETWORK || "testnet-10").toLowerCase();
const ADDRESS_HRP = NETWORK === "mainnet" ? "jio" : "jiotest";
const dagBlockCache = new Map();
const inFlightBlockFetches = new Map();
const dagWindowCache = new Map();
const DAG_BLOCK_CACHE_MAX = 2500;
const DAG_WINDOW_TTL_MS = 500;

function hashToStableId(hashHex) {
  // Deterministic 48-bit positive safe integer from block hash so KGI sprite keys stay stable across polls.
  return parseInt(String(hashHex || "").slice(0, 12), 16) || 1;
}

const BECH32M_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32M_CONST = 0x2bc830a3;

function bech32Polymod(values) {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = (((chk & 0x01ffffff) << 5) ^ v) >>> 0;
    for (let i = 0; i < 5; i++) {
      if ((top >>> i) & 1) {
        chk = (chk ^ GEN[i]) >>> 0;
      }
    }
  }
  return chk >>> 0;
}

function bech32HrpExpand(hrp) {
  const out = [];
  for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) >>> 5);
  out.push(0);
  for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) & 0x1f);
  return out;
}

function convertBits(data, fromBits, toBits, pad) {
  let acc = 0;
  let bits = 0;
  const ret = [];
  const maxv = (1 << toBits) - 1;
  for (const value of data) {
    acc = (acc << fromBits) | value;
    bits += fromBits;
    while (bits >= toBits) {
      bits -= toBits;
      ret.push((acc >>> bits) & maxv);
    }
  }
  if (pad && bits > 0) {
    ret.push((acc << (toBits - bits)) & maxv);
  }
  return ret;
}

function bech32mEncode(hrp, payloadBytes) {
  const data5 = convertBits(payloadBytes, 8, 5, true);
  const chkInput = [...bech32HrpExpand(hrp), ...data5, 0, 0, 0, 0, 0, 0];
  const modVal = (bech32Polymod(chkInput) ^ BECH32M_CONST) >>> 0;
  let out = hrp + ":";
  for (const v of data5) out += BECH32M_CHARSET[v];
  for (let i = 0; i < 6; i++) {
    out += BECH32M_CHARSET[(modVal >>> (5 * (5 - i))) & 0x1f];
  }
  return out;
}

function toByteArray(val) {
  if (Array.isArray(val)) return val;
  if (Buffer.isBuffer(val)) return Array.from(val);
  if (typeof val === "string" && /^[0-9a-fA-F]+$/.test(val) && val.length % 2 === 0) {
    return Array.from(Buffer.from(val, "hex"));
  }
  return [];
}

function scriptToAddress(script, hrp = ADDRESS_HRP) {
  const bytes = toByteArray(script);
  if (bytes.length === 0) return "";
  // pay_to_address_script for Version::PubKeyHashPQ (0x02): [0xaa, 0x20, <32 bytes>, 0xab]
  if (bytes.length === 35 && bytes[0] === 0xaa && bytes[1] === 0x20 && bytes[34] === 0xab) {
    return bech32mEncode(hrp, [0x02, ...bytes.slice(2, 34)]);
  }
  // pay_to_address_script for Version::PubKey (0x00): [0x20, <32 bytes>, op] or [0x21, <33 bytes>, op]
  if (
    (bytes.length === 34 && bytes[0] === 0x20) ||
    (bytes.length === 35 && bytes[0] === 0x21)
  ) {
    return bech32mEncode(hrp, [0x00, ...bytes.slice(1, bytes.length - 1)]);
  }
  // Raw 32-byte commitment emitted by rusty-jio make_coinbase_data (Version::PubKeyHashPQ = 0x02)
  if (bytes.length === 32) {
    return bech32mEncode(hrp, [0x02, ...bytes]);
  }
  return bytesToHex(bytes).slice(0, 42);
}

function parseCoinbaseExtraData(payload) {
  const bytes = toByteArray(payload);
  // Coinbase payload: 8B blue_score + 8B subsidy + 2B spk_version + 1B spk_len + spk + extra_data
  if (bytes.length < 19) return "";
  const spkLen = bytes[18];
  const extraOffset = 19 + spkLen;
  if (bytes.length <= extraOffset) return "";
  const raw = Buffer.from(bytes.slice(extraOffset)).toString("utf8");
  return raw.replace(/[\x00-\x1f\x7f]/g, "").trim();
}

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
        scriptPublicKeyAddress: scriptToAddress(out.scriptPublicKey && out.scriptPublicKey.script),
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
  const daaScore = h.daaScore ?? h.daa_score ?? 0;
  const blueScore = h.blueScore ?? h.blue_score ?? 0;
  const blueWork = h.blueWork ?? h.blue_work ?? 0;
  const pruningPoint = h.pruningPoint ?? h.pruning_point;
  return {
    header: {
      version: h.version,
      hashMerkleRoot: bytesToHex(h.hashMerkleRoot ?? h.hash_merkle_root),
      acceptedIdMerkleRoot: bytesToHex(h.acceptedIdMerkleRoot ?? h.accepted_id_merkle_root),
      utxoCommitment: bytesToHex(h.utxoCommitment ?? h.utxo_commitment),
      timestamp: String(h.timestamp || 0),
      bits: h.bits,
      nonce: String(h.nonce || 0),
      daaScore: String(daaScore),
      blueWork: String(blueWork),
      blueScore: String(blueScore),
      pruningPoint: bytesToHex(pruningPoint),
      parents: [{ parentHashes: parents }],
    },
    transactions: txs,
    verboseData: {
      hash: bytesToHex(h.hash),
      difficulty: bitsToDifficulty(h.bits),
      selectedParentHash: parents[0] || "",
      transactionIds: txs.map((t) => t.verboseData.transactionId),
      blueScore: String(blueScore),
      isChainBlock: true,
    },
    extra: {
      color: "blue",
      minerAddress:
        (txs[0] && txs[0].outputs && txs[0].outputs[0] && txs[0].outputs[0].verboseData.scriptPublicKeyAddress) ||
        "jiopad-miner",
      minerInfo:
        parseCoinbaseExtraData(
          blk.transactions && blk.transactions[0] && blk.transactions[0].payload
        ) || "jiopad-node",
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
      script_public_key_address: scriptToAddress(out.scriptPublicKey && out.scriptPublicKey.script),
      script_public_key_type: "pubkey",
    })),
  };
}

async function fetchDagBlock(hashBytes) {
  const hex = bytesToHex(hashBytes);
  const cached = dagBlockCache.get(hex);
  if (cached) {
    // Refresh insertion order for LRU eviction.
    dagBlockCache.delete(hex);
    dagBlockCache.set(hex, cached);
    return cached;
  }
  const existing = inFlightBlockFetches.get(hex);
  if (existing) return existing;

  const promise = wrpcCall({
    GetBlock: { hash: hashBytes, include_transactions: false },
  })
    .then((resp) => {
      const blk = resp && resp.GetBlock ? resp.GetBlock.block : null;
      if (blk && blk.header) {
        dagBlockCache.set(hex, blk);
        if (dagBlockCache.size > DAG_BLOCK_CACHE_MAX) {
          dagBlockCache.delete(dagBlockCache.keys().next().value);
        }
      }
      return blk;
    })
    .finally(() => {
      inFlightBlockFetches.delete(hex);
    });

  inFlightBlockFetches.set(hex, promise);
  return promise;
}

async function buildDagWindow(seedHashesBytes, maxLevels) {
  if (!Array.isArray(seedHashesBytes) || seedHashesBytes.length === 0) {
    return { blocks: [], edges: [], heightGroups: [] };
  }
  const levels = Math.max(1, Math.min(maxLevels || 20, 60));
  const maxBlocks = Math.min(levels * 6, 240);
  const cacheKey = `${levels}:${seedHashesBytes.map(bytesToHex).join(",")}`;
  const now = Date.now();
  const cachedWindow = dagWindowCache.get(cacheKey);
  if (cachedWindow && now - cachedWindow.ts < DAG_WINDOW_TTL_MS) {
    return cachedWindow.promise;
  }

  const windowPromise = (async () => {
    const visited = new Map();
    const queue = [...seedHashesBytes];

    while (queue.length > 0 && visited.size < maxBlocks) {
      const batch = queue.splice(0, 16);
      const results = await Promise.all(
        batch.map((hb) => fetchDagBlock(hb).catch(() => null))
      );
      for (const blk of results) {
        if (!blk || !blk.header) continue;
        const hashHex = bytesToHex(blk.header.hash);
        if (visited.has(hashHex)) continue;
        visited.set(hashHex, blk);
        const parentsByLevel = blk.header.parentsByLevel || blk.header.parents_by_level;
        const directParents =
          Array.isArray(parentsByLevel) && parentsByLevel[0]
            ? parentsByLevel[0]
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
    const ba = Number(a.header.blueScore ?? a.header.blue_score ?? 0);
    const bb = Number(b.header.blueScore ?? b.header.blue_score ?? 0);
    if (ba !== bb) return ba - bb;
    return bytesToHex(a.header.hash).localeCompare(bytesToHex(b.header.hash));
  });

  const hashToId = new Map();
  rawBlocks.forEach((blk) => {
    const hashHex = bytesToHex(blk.header.hash);
    hashToId.set(hashHex, hashToStableId(hashHex));
  });

  const vspcSet = new Set();
  let curHex = seedHashesBytes.length > 0 ? bytesToHex(seedHashesBytes[0]) : null;
  while (curHex && visited.has(curHex) && !vspcSet.has(curHex)) {
    vspcSet.add(curHex);
    const blk = visited.get(curHex);
    const parentsByLevel = blk.header.parentsByLevel || blk.header.parents_by_level;
    const p0 =
      Array.isArray(parentsByLevel) &&
      parentsByLevel[0] &&
      parentsByLevel[0][0]
        ? bytesToHex(parentsByLevel[0][0])
        : null;
    curHex = p0;
  }

  const heightGroupCounts = new Map();
  const blockHeightGroupIndex = new Map();
  for (const blk of rawBlocks) {
    const h = Number(blk.header.blueScore ?? blk.header.blue_score ?? 0);
    const idx = heightGroupCounts.get(h) || 0;
    blockHeightGroupIndex.set(bytesToHex(blk.header.hash), idx);
    heightGroupCounts.set(h, idx + 1);
  }

  const blocks = rawBlocks.map((blk) => {
    const hashHex = bytesToHex(blk.header.hash);
    const id = hashToId.get(hashHex);
    const height = Number(blk.header.blueScore ?? blk.header.blue_score ?? 0);
    const parentsByLevel = blk.header.parentsByLevel || blk.header.parents_by_level;
    const directParents =
      Array.isArray(parentsByLevel) && parentsByLevel[0]
        ? parentsByLevel[0]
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
      daaScore: Number(blk.header.daaScore ?? blk.header.daa_score ?? 0),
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

  if (blocks.length === 0) {
    dagWindowCache.delete(cacheKey);
  }
  return { blocks, edges, heightGroups };
  })().catch((err) => {
    dagWindowCache.delete(cacheKey);
    throw err;
  });

  dagWindowCache.set(cacheKey, { ts: now, promise: windowPromise });
  if (dagWindowCache.size > 32) {
    dagWindowCache.delete(dagWindowCache.keys().next().value);
  }
  return windowPromise;
}

module.exports = {
  wrpcCall,
  bytesToHex,
  hexToBytes,
  bitsToDifficulty,
  scriptToAddress,
  formatBlock,
  formatTx,
  buildDagWindow,
};
