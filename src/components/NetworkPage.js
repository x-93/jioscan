import { useEffect, useState } from "react";
import { Col, Container, Row, Spinner, Table } from "react-bootstrap";
import { Link } from "react-router-dom";
import CopyButton from "./CopyButton";
import { getBlockdagInfo, getJiopadInfo } from "../jio-api-client";

const NetworkPage = () => {
  const [jiopad, setJiopad] = useState(null);
  const [dag, setDag] = useState(null);
  const [peersData, setPeersData] = useState({ count: 0, peers: [] });
  const [mempoolData, setMempoolData] = useState({ count: 0, entries: [] });
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    try {
      const [info, blockdag, peersResp, mempoolResp] = await Promise.all([
        getJiopadInfo().catch(() => null),
        getBlockdagInfo().catch(() => null),
        fetch("/api/info/peers").then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch("/api/info/mempool").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      if (info) setJiopad(info);
      if (blockdag) setDag(blockdag);
      if (peersResp) setPeersData(peersResp);
      if (mempoolResp) setMempoolData(mempoolResp);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 5000);
    return () => clearInterval(timer);
  }, []);

  if (loading && !jiopad && !dag) {
    return (
      <div className="blockinfo-page">
        <Container className="webpage py-5 text-center" fluid>
          <Spinner animation="border" variant="primary" />
        </Container>
      </div>
    );
  }

  return (
    <div className="blockinfo-page">
      <Container className="webpage px-md-5" fluid>
        <div className="blockinfo-content mb-4">
          <div className="blockinfo-header">
            <h4 className="d-flex flex-row align-items-center mb-0">Node &amp; Network Status</h4>
          </div>
          <Container className="blockinfo-table mx-0" fluid>
            <Row className="blockinfo-row">
              <Col className="blockinfo-key" lg={3}>Network</Col>
              <Col className="blockinfo-value" lg={9}>{jiopad?.networkName || dag?.networkName || "-"}</Col>
            </Row>
            <Row className="blockinfo-row">
              <Col className="blockinfo-key" lg={3}>Node Version</Col>
              <Col className="blockinfo-value" lg={9}>jiopad {jiopad?.serverVersion || "-"}</Col>
            </Row>
            <Row className="blockinfo-row">
              <Col className="blockinfo-key" lg={3}>P2P Node ID</Col>
              <Col className="blockinfo-value-mono" lg={9}>
                {jiopad?.p2pId || "-"}
                {jiopad?.p2pId && <CopyButton text={jiopad.p2pId} />}
              </Col>
            </Row>
            <Row className="blockinfo-row">
              <Col className="blockinfo-key" lg={3}>Sync &amp; Index State</Col>
              <Col className="blockinfo-value" lg={9}>
                Synced: <strong>{jiopad?.isSynced ? "Yes" : "No"}</strong> &nbsp;|&nbsp;
                UTXO Indexed: <strong>{jiopad?.isUtxoIndexed ? "Yes" : "No"}</strong> &nbsp;|&nbsp;
                Connected Peers: <strong>{peersData.count ?? jiopad?.peerCount ?? 0}</strong> &nbsp;|&nbsp;
                Mempool Txs: <strong>{mempoolData.count ?? jiopad?.mempoolSize ?? 0}</strong>
              </Col>
            </Row>
            <Row className="blockinfo-row">
              <Col className="blockinfo-key" lg={3}>Virtual DAA Score / Difficulty</Col>
              <Col className="blockinfo-value" lg={9}>
                {dag?.virtualDaaScore ?? "-"} &nbsp;|&nbsp; Difficulty: <strong>{dag?.difficulty ?? "-"}</strong>
              </Col>
            </Row>
            <Row className="blockinfo-row">
              <Col className="blockinfo-key" lg={3}>Sink Block</Col>
              <Col className="blockinfo-value-mono" lg={9}>
                {dag?.sink && !/^0+$/.test(dag.sink) ? (
                  <>
                    <Link to={`/blocks/${dag.sink}`} className="blockinfo-link">{dag.sink}</Link>
                    <CopyButton text={dag.sink} />
                  </>
                ) : "-"}
              </Col>
            </Row>
            <Row className="blockinfo-row">
              <Col className="blockinfo-key" lg={3}>Pruning Point</Col>
              <Col className="blockinfo-value-mono" lg={9}>
                {dag?.pruningPointHash ? (
                  <>
                    <Link to={`/blocks/${dag.pruningPointHash}`} className="blockinfo-link">{dag.pruningPointHash}</Link>
                    <CopyButton text={dag.pruningPointHash} />
                  </>
                ) : "-"}
              </Col>
            </Row>
            <Row className="blockinfo-row border-bottom-0">
              <Col className="blockinfo-key" lg={3}>DAG Tip Hashes ({dag?.tipHashes?.length || 0})</Col>
              <Col className="blockinfo-value-mono" lg={9}>
                {dag?.tipHashes?.length ? (
                  <ul className="list-unstyled mb-0">
                    {dag.tipHashes.map((h) => (
                      <li key={h}>
                        <Link to={`/blocks/${h}`} className="blockinfo-link">{h}</Link>
                        <CopyButton text={h} />
                      </li>
                    ))}
                  </ul>
                ) : "-"}
              </Col>
            </Row>
          </Container>
        </div>

        <div className="blockinfo-content mb-4">
          <div className="blockinfo-header">
            <h4 className="d-flex flex-row align-items-center mb-0">Connected Peers ({peersData.count})</h4>
          </div>
          <div className="p-3 table-responsive">
            <Table hover size="sm" className="mb-0">
              <thead>
                <tr>
                  <th>Address</th>
                  <th>Direction</th>
                  <th>User Agent</th>
                  <th>Ping (ms)</th>
                  <th>IBD Peer</th>
                </tr>
              </thead>
              <tbody>
                {peersData.peers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted text-center py-3">
                      No external peers currently connected to seed node
                    </td>
                  </tr>
                ) : (
                  peersData.peers.map((p, idx) => (
                    <tr key={p.id || idx}>
                      <td className="font-monospace">{p.address || p.id}</td>
                      <td>{p.isOutbound ? "Outbound" : "Inbound"}</td>
                      <td>{p.userAgent || "-"}</td>
                      <td>{p.lastPingDuration ?? "-"}</td>
                      <td>{p.isIbdPeer ? "Yes" : "No"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </div>
        </div>

        <div className="blockinfo-content">
          <div className="blockinfo-header">
            <h4 className="d-flex flex-row align-items-center mb-0">Mempool Transactions ({mempoolData.count})</h4>
          </div>
          <div className="p-3 table-responsive">
            <Table hover size="sm" className="mb-0">
              <thead>
                <tr>
                  <th>Transaction ID</th>
                  <th>Inputs</th>
                  <th>Outputs</th>
                  <th>Fee (JIO)</th>
                  <th>Orphan</th>
                </tr>
              </thead>
              <tbody>
                {mempoolData.entries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted text-center py-3">
                      Mempool is currently empty
                    </td>
                  </tr>
                ) : (
                  mempoolData.entries.map((entry, idx) => {
                    const tx = entry.transaction || {};
                    return (
                      <tr key={tx.transaction_id || idx}>
                        <td className="font-monospace">
                          <Link to={`/txs/${tx.transaction_id}`} className="blockinfo-link">
                            {tx.transaction_id}
                          </Link>
                        </td>
                        <td>{tx.inputs?.length || 0}</td>
                        <td>{tx.outputs?.length || 0}</td>
                        <td>{(Number(entry.fee || 0) / 1e8).toFixed(8)}</td>
                        <td>{entry.isOrphan ? "Yes" : "No"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </Table>
          </div>
        </div>
      </Container>
    </div>
  );
};

export default NetworkPage;
