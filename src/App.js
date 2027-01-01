import 'bootstrap/dist/css/bootstrap.min.css';
import 'font-awesome/css/font-awesome.min.css';
import { useEffect, useRef, useState } from 'react';
import { Button, Col, Container, Form, InputGroup, Nav, Navbar, OverlayTrigger, Row, Tooltip } from 'react-bootstrap';
import { BiDonateHeart } from 'react-icons/bi';
import { FaGithub } from 'react-icons/fa';
import { SiFastapi } from 'react-icons/si';
import { useLocation, useNavigate } from 'react-router';
import { Link, NavLink, Route, Routes } from "react-router-dom";
import "react-toggle/style.css";
import './App.scss';
import AddressInfoPage from './components/AddressInfo';
import BlockInfo from './components/BlockInfo';
import BlocksPage from './components/BlocksPage';
import BlueScoreContext from './components/BlueScoreContext';
import LastBlocksContext from './components/LastBlocksContext';
import NotFound from './components/NotFound';
import PriceContext from './components/PriceContext';
import TransactionInfo from './components/TransactionInfo';
import TxPage from './components/TxPage';
import DagPage from './jgi/DagPage';
import NetworkPage from './components/NetworkPage';
import Dashboard from './Dashboard';
import { getBlock } from './jio-api-client';
import { ADDRESS_PREFIX, API_SERVER, JIO_UNIT, SOCKET_SERVER, SUFFIX } from "./explorer_constants";
import MempoolContext from "./components/MempoolContext";
import LiveMetricsContext from "./components/LiveMetricsContext";
// import 'moment/min/locales';

// var locale = window.navigator.userLanguage || window.navigator.language || "en";
// moment.locale(locale);
// moment.locale('en');

const buildVersion = process.env.REACT_APP_VERCEL_GIT_COMMIT_SHA || "xxxxxx";


document.addEventListener("DOMContentLoaded", function () {
    window.addEventListener('scroll', function () {
        if (window.location.pathname == "/") {

            if (window.scrollY > 200) {
                document.getElementById('navbar_top').classList.add('fixed-top');
            } else {
                document.getElementById('navbar_top').classList.remove('fixed-top');
            }
        }
    });
});

function App() {
    const [price, setPrice] = useState("")
    const [marketData, setMarketData] = useState("")

    const [blocks, setBlocks] = useState([]);
    const [blueScore, setBlueScore] = useState(0);
    const [mempool, setMempool] = useState(0);
    const [liveMetrics, setLiveMetrics] = useState(null);
    const [isConnected, setIsConnected] = useState();

    const location = useLocation()
    const navigate = useNavigate()

    const blocksRef = useRef(blocks);
    blocksRef.current = blocks;
    const isFetchingLiveRef = useRef(false);


    const search = async (e) => {
        e.preventDefault();
        const v = (e.target.searchbox.value || "").trim()
        if (!v) return

        if (v.length == 64) {
            getBlock(v).then(
                data => {
                    if (data?.detail == "Block not found" || data?.error == "Block not found") {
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

        e.target.searchbox.value = ""
    }

    const updatePrice = () => {
        fetch(`${API_SERVER}/info/market-data`, {
            headers: { "Cache-Control": "no-cache" }
        })
            .then(response => response.json())
            .then(data => {
                if (process.env.REACT_APP_NETWORK?.startsWith("testnet")) {
                    setPrice(0)
                } else {
                    setPrice(data['current_price']['usd'].toFixed(4));
                }
                setMarketData(data);
            })
            .catch(r => console.log(r))
    }

    useEffect(() => {
        updatePrice()

        const intervalPrice = setInterval(() => {
            updatePrice()
        }, 60000);

        const fetchLive = () => {
            if (isFetchingLiveRef.current) return;
            isFetchingLiveRef.current = true;
            fetch(`${API_SERVER}/live`, {
                cache: "no-store",
                headers: { "Cache-Control": "no-cache" }
            })
                .then(r => r.ok ? r.json() : null)
                .then(data => {
                    if (!data) return;
                    setIsConnected(true);
                    if (Array.isArray(data.blocks)) setBlocks(data.blocks);
                    if (typeof data.blueScore === "number") setBlueScore(data.blueScore);
                    if (typeof data.mempool === "number") setMempool(data.mempool);
                    if (data.metrics) setLiveMetrics(data.metrics);
                })
                .catch(() => setIsConnected(false))
                .finally(() => {
                    isFetchingLiveRef.current = false;
                });
        };

        fetchLive();
        const intervalLive = setInterval(fetchLive, 1500);

        const onKeyDown = (e) => {
            const tag = e.target?.tagName;
            if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
                const box = document.getElementById("search-box-high") || document.querySelector('input[name="searchInput"]');
                if (box) {
                    e.preventDefault();
                    box.focus();
                }
            }
        };
        window.addEventListener("keydown", onKeyDown);

        return () => {
            clearInterval(intervalPrice);
            clearInterval(intervalLive);
            window.removeEventListener("keydown", onKeyDown);
        }
    }, [])


    const closeMenuIfNeeded = () => {
        if (document.getElementById("responsive-navbar-nav")?.classList.contains('show')) {
            document.getElementsByClassName("navbar-toggler")[0]?.click()
        }
    }

    const isJgiRoute = /^\/(dag|jgi)(\/|$)/i.test(location.pathname);

    //<Button variant="primary">Go!</Button>
    return (
        <LastBlocksContext.Provider value={{ blocks, isConnected }}>
            <PriceContext.Provider value={{ price, marketData }}>
                <BlueScoreContext.Provider value={{ blueScore }}>
                    <MempoolContext.Provider value={{ mempool }}>
                        <LiveMetricsContext.Provider value={{ metrics: liveMetrics, isConnected }}>
                        <div className="big-page">
                            {!isJgiRoute && (
                            <Navbar expand="md" bg="light" variant="light" sticky="top" id="navbar_top"
                                className={location.pathname == "/" ? "" : "fixed-top"}>
                                <Container id="navbar-container" fluid>
                                    <div className="navbar-title">
                                        <Navbar.Brand>
                                            <Link to="/">
                                                <div className="navbar-brand">
                                                    <img className="shake" src="/k-icon-glow.png"
                                                        style={{
                                                            "marginRight": ".5rem",
                                                            width: "4rem",
                                                            height: "4rem"
                                                        }} />
                                                    <div
                                                        className="navbar-brand-text text-start">JIO<br />EXPLORER{SUFFIX}
                                                    </div>
                                                </div>
                                            </Link>
                                        </Navbar.Brand>
                                    </div>

                                    <Navbar.Toggle aria-controls="responsive-navbar-nav" />
                                    <Navbar.Collapse id="responsive-navbar-nav">
                                        <Nav className="me-3">
                                            <Nav.Item><NavLink className="nav-link fs-5" onClick={closeMenuIfNeeded}
                                                to={`/`}>Dashboard</NavLink></Nav.Item>
                                            <Nav.Item><NavLink className="nav-link fs-5" onClick={closeMenuIfNeeded}
                                                to={`/blocks`}>Blocks</NavLink></Nav.Item>
                                            <Nav.Item><NavLink className="nav-link fs-5" onClick={closeMenuIfNeeded}
                                                to={`/txs`}>Transactions</NavLink></Nav.Item>
                                            <Nav.Item><NavLink className="nav-link fs-5" onClick={closeMenuIfNeeded}
                                                to={`/dag`}>DAG</NavLink></Nav.Item>
                                            <Nav.Item><NavLink className="nav-link fs-5" onClick={closeMenuIfNeeded}
                                                to={`/network`}>Network</NavLink></Nav.Item>
                                        </Nav>
                                        {location.pathname !== "/" && (
                                        <Form onSubmit={search} className="flex-grow-1 mx-md-3 my-2 my-md-0" style={{ maxWidth: "460px" }}>
                                            <InputGroup className="search-box-group">
                                                <Form.Control className="shadow-none"
                                                    name="searchbox" id="search-box-high" type="text"
                                                    placeholder="Search address, block, tx, or DAA score (Press /)" />
                                                <Button type="submit" className="shadow-none searchButton"
                                                    variant="light"><i
                                                        className='fa fa-search' /></Button>
                                            </InputGroup>
                                        </Form>
                                        )}
                                        <div className='ms-auto d-none d-md-flex align-items-center'>
                                            <span className="network-pill">jio-testnet-10</span>
                                        </div>
                                    </Navbar.Collapse>
                                </Container>
                            </Navbar>
                            )}
                            <Routes>
                                <Route path="/" element={<Dashboard />} />
                                <Route path="/blocks" element={<BlocksPage />} />
                                <Route path="/blocks/:id" element={<BlockInfo />} />
                                <Route path="/blocks/:id/:txview" element={<BlockInfo />} />
                                <Route path="/addresses/:addr" element={<AddressInfoPage />} />
                                <Route path="/txs" element={<TxPage />} />
                                <Route path="/txs/:id" element={<TransactionInfo />} />
                                <Route path="/dag" element={<DagPage />} />
                                <Route path="/jgi" element={<DagPage />} />
                                <Route path="/jgi/*" element={<DagPage />} />
                                <Route path="/network" element={<NetworkPage />} />
                                <Route path="*" element={<NotFound />} />
                            </Routes>
                            {/* <div className="alpha">ALPHA VERSION</div> */}
                        </div>
                        <div className="text-dark footerfull d-flex flex-row justify-content-center px-0">
                            <Container className="footer webpage px-sm-5 py-3 text-center madewith" fluid>
                                <Row className="d-none d-sm-block">
                                    <Col>
                                        Made with <font className="fs-5" color="red">♥</font> by Jio developers
                                        <span className="ms-3">
                                            <OverlayTrigger placement="left" overlay={<Tooltip id="github">Source code</Tooltip>}>
                                                <a className="blockinfo-link" href="https://github.com/lAmeR1/jio-explorer"
                                                    target="_blank"><FaGithub size="1.3rem" /></a>
                                            </OverlayTrigger>
                                            <OverlayTrigger placement="right" overlay={<Tooltip id="donate">Donation address</Tooltip>}>
                                                <Link className="blockinfo-link ms-3"
                                                    to="/addresses/jio:qqkqkzjvr7zwxxmjxjkmxxdwju9kjs6e9u82uh59z07vgaks6gg62v8707g73"><BiDonateHeart
                                                        size="1.3rem" /></Link>
                                            </OverlayTrigger>
                                            <OverlayTrigger placement="right" overlay={<Tooltip id="github">REST-API server</Tooltip>}>
                                                <a className="blockinfo-link ms-3" href="https://api.jio.org/" target="_blank"><SiFastapi
                                                    size="1.3rem" /></a>
                                            </OverlayTrigger>
                                        </span>
                                        <span className="px-3 build">|</span>
                                        <span className="build">Build version: {buildVersion.substring(0, 8)}</span>
                                    </Col>
                                </Row>
                                <Row className="d-sm-none px-0">
                                    <Col className="px-0">
                                        Made with <font className="fs-5" color="red">♥</font> by Jio developers
                                    </Col>
                                </Row>
                                <Row className="py-1 d-sm-none px-0">
                                    <Col>
                                        <span className="ms-2">
                                            <OverlayTrigger placement="left" overlay={<Tooltip id="github">Source code</Tooltip>}>
                                                <a className="blockinfo-link" href="https://github.com/lAmeR1/jio-explorer"
                                                    target="_blank"><FaGithub size="1.1rem" /></a>
                                            </OverlayTrigger>
                                            <OverlayTrigger placement="right" overlay={<Tooltip id="donate">Donation address</Tooltip>}>
                                                <Link className="blockinfo-link ms-2"
                                                    to="/addresses/jio:qqkqkzjvr7zwxxmjxjkmxxdwju9kjs6e9u82uh59z07vgaks6gg62v8707g73"><BiDonateHeart
                                                        size="1.1rem" /></Link>
                                            </OverlayTrigger>
                                            <OverlayTrigger placement="right" overlay={<Tooltip id="github">REST-API server</Tooltip>}>
                                                <a className="blockinfo-link ms-2" href="https://api.jio.org/" target="_blank"><SiFastapi
                                                    size="1.1rem" /></a>
                                            </OverlayTrigger>
                                        </span>
                                    </Col>
                                </Row>
                                <Row className="d-sm-none px-0">
                                    <Col>
                                        <span className="build">Build version: {buildVersion.substring(0, 8)}</span>
                                    </Col>
                                </Row>
                            </Container>
                        </div>
                        </LiveMetricsContext.Provider>
                    </MempoolContext.Provider>
                </BlueScoreContext.Provider>
            </PriceContext.Provider>
        </LastBlocksContext.Provider>

    );
}

export default App;
