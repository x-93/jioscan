import 'bootstrap/dist/css/bootstrap.min.css';
import 'font-awesome/css/font-awesome.min.css';
import { useContext, useState } from 'react';
import { Button, Col, Container, Form, InputGroup, Modal, Row, Spinner } from 'react-bootstrap';
import { useNavigate } from 'react-router';
import { Link } from 'react-router-dom';
import { FaProjectDiagram } from 'react-icons/fa';
import './App.scss';
import BalanceModal from './components/BalanceModal';
import BlockDAGBox from './components/BlockDAG';
import BlockOverview from './components/BlockOverview';
import CoinsupplyBox from './components/CoinsupplyBox';
import MarketDataBox from './components/MarketDataBox';
import TxOverview from './components/TxOverview';
import BlueScoreContext from './components/BlueScoreContext';
import LastBlocksContext from './components/LastBlocksContext';
import MempoolContext from './components/MempoolContext';
import LiveMetricsContext from './components/LiveMetricsContext';
import { getBlock } from './jio-api-client';
import { numberWithCommas } from './helper';
import { ADDRESS_PREFIX, BPS, SUFFIX } from "./explorer_constants";


function Dashboard() {

    const [show, setShow] = useState(false);
    const navigate = useNavigate()
    const { blueScore } = useContext(BlueScoreContext);
    const { blocks, isConnected } = useContext(LastBlocksContext);
    const { mempool } = useContext(MempoolContext);
    const { metrics } = useContext(LiveMetricsContext);

    const handleClose = () => setShow(false);
    const handleShow = () => setShow(true);

    const [showLoadingModal, setShowLoadingModal] = useState(false)

    const [balance, setBalance] = useState(0);
    const [address, setAddress] = useState(ADDRESS_PREFIX);

    let liveTps = "0.00";
    if (Array.isArray(blocks) && blocks.length >= 2) {
        const sorted = [...blocks].sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
        const spanSec = Math.max(1, (Number(sorted[sorted.length - 1].timestamp) - Number(sorted[0].timestamp)) / 1000);
        const totalTx = sorted.reduce((acc, b) => acc + Number(b.txCount || 0), 0);
        liveTps = (totalTx / spanSec).toFixed(2);
    }

    const search = (e) => {
        e.preventDefault();
        const v = e.target.searchInput.value

        setShowLoadingModal(true);

        if (v.length === 64) {
            getBlock(v).then(
                data => {
                    if (data.detail === "Block not found" || data.error === "Block not found") {
                        navigate(`/txs/${v}`)
                    } else {
                        navigate(`/blocks/${v}`)
                    }
                }
            ).catch(() => {
                navigate(`/txs/${v}`)
            })
        } else if (v.startsWith(ADDRESS_PREFIX) || v.startsWith("jio:") || v.startsWith("jiotest:")) {
            navigate(`/addresses/${v}`)
        } else if (/^\d+$/.test(v)) {
            fetch(`/api/blockByDaaScore/${v}`)
                .then(r => (r.ok ? r.json() : null))
                .then(data => {
                    if (data?.hash) navigate(`/blocks/${data.hash}`)
                })
                .catch(() => {})
        }

        setShowLoadingModal(false);

    }


    //<Button variant="primary">Go!</Button>
    return (
        <div>
            <Modal show={showLoadingModal} animation={false} centered>
                <Modal.Body className="d-flex flex-row justify-content-center" style={{ backgroundColor: "#181D30" }}>
                    <Spinner animation="border" variant="primary" size="xl" /></Modal.Body>
            </Modal>
            <div className="etherscan-hero">
                <Container className="webpage" fluid>
                    <Row className="align-items-center g-3">
                        <Col xs={12} lg={8}>
                            <h1 className="etherscan-hero-title">The Jio Blockchain Explorer</h1>
                            <Form onSubmit={search} className="etherscan-hero-search">
                                <InputGroup>
                                    <Form.Control
                                        name="searchInput"
                                        type="text"
                                        placeholder="Search by Address / Txn Hash / Block Hash / DAA Score"
                                    />
                                    <Button type="submit">
                                        <i className="fa fa-search" />
                                    </Button>
                                </InputGroup>
                            </Form>
                        </Col>
                        <Col xs={12} lg={4} className="d-flex justify-content-lg-end">
                            <Link to="/dag" className="live-dag-cta">
                                <FaProjectDiagram />
                                <span>Explore Live BlockDAG</span>
                            </Link>
                        </Col>
                    </Row>
                </Container>
            </div>
            <div className="row2">
                <Container className="secondRow webpage" fluid>
                    <div className="live-telemetry-bar mb-4">
                        <div className="live-telemetry-left">
                            <span className={`live-status-badge ${isConnected ? "is-live" : "is-offline"}`}>
                                <span className="live-dot" />
                                {isConnected ? "LIVE TELEMETRY" : "CONNECTING"}
                            </span>
                            <div className="live-kpis">
                                <div className="live-kpi">
                                    <span className="live-kpi-label">DAA / Blue Score</span>
                                    <span className="live-kpi-value tabular-nums">{numberWithCommas(metrics?.virtualDaaScore || blueScore || 0)}</span>
                                </div>
                                <div className="live-kpi">
                                    <span className="live-kpi-label">Throughput</span>
                                    <span className="live-kpi-value tabular-nums">{liveTps} TPS · {BPS} BPS</span>
                                </div>
                                <div className="live-kpi">
                                    <span className="live-kpi-label">Mempool</span>
                                    <span className="live-kpi-value tabular-nums">{numberWithCommas(mempool || 0)} TXs</span>
                                </div>
                                <div className="live-kpi">
                                    <span className="live-kpi-label">Peers</span>
                                    <span className="live-kpi-value tabular-nums">{metrics?.peerCount ?? 0}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    <Row className="g-3">
                        <Col sm={12} md={6} xl={4} className="d-flex">
                            <div className="infoBox w-100 d-flex">
                                <CoinsupplyBox />
                            </div>
                        </Col>
                        <Col sm={12} md={6} xl={4} className="d-flex">
                            <div className="infoBox w-100 d-flex"><BlockDAGBox /></div>
                        </Col>
                        <Col sm={12} md={12} xl={4} className="d-flex">
                            <div className="infoBox w-100 d-flex"><MarketDataBox /></div>
                        </Col>
                    </Row>
                </Container>
            </div>
            {/* <div className="row3">
        <Container className="thirdRow webpage" fluid>
          <Row>
            <Col xs={12}><BlockDagVisualization /></Col>
          </Row>
        </Container>
      </div> */}
            <div className="row4">
                <Container className="fourthRow webpage" fluid>
                    <Row>
                        <Col className="" xs={12} lg={6}><BlockOverview lines={12} small /></Col>
                        <Col className="mt-5 mt-lg-0" xs={12} lg={6}><TxOverview lines={12} /></Col>
                    </Row>
                </Container>
            </div>
            <BalanceModal handleClose={handleClose} show={show} address={address} balance={balance} />


        </div>

    );
}

export default Dashboard;
