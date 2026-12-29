const net = require("net");

const RPC_HOST = process.env.JIOPAD_RPC_HOST || "82.67.67.39";
const RPC_PORT = parseInt(process.env.JIOPAD_RPC_PORT || "17110", 10);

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

function formatBlock(blk) {
  if (!blk || !blk.header) return null;
  const h = blk.header;
  const parents =
    Array.isArray(h.parentsByLevel) && h.parentsByLevel[0]
      ? h.parentsByLevel[0].map(bytesToHex)
      : [];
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
    transactions: (blk.transactions || []).map(formatTx),
    verboseData: {
      hash: bytesToHex(h.hash),
      difficulty: 1,
      selectedParentHash: parents[0] || "",
      transactionIds: (blk.transactions || []).map((t) => bytesToHex(t.id)),
      blueScore: String(h.blueScore || 0),
      isChainBlock: true,
    },
  };
}

function formatTx(tx) {
  if (!tx) return null;
  return {
    subnetwork_id: bytesToHex(tx.subnetworkId),
    transaction_id: bytesToHex(tx.id),
    hash: bytesToHex(tx.id),
    mass: "0",
    block_time: Date.now(),
    is_accepted: true,
    accepting_block_hash: "",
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

module.exports = {
  wrpcCall,
  bytesToHex,
  hexToBytes,
  formatBlock,
  formatTx,
};
