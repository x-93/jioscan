import moment from "moment";
import { useEffect, useState } from "react";
import { Button, Container, Spinner } from "react-bootstrap";
import { FaDiceD20, FaSyncAlt } from "react-icons/fa";
import { Link } from "react-router-dom";
import { numberWithCommas } from "../helper";
import { getBlocksList } from "../jio-api-client";

const BlocksPage = () => {
    const [blocks, setBlocks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [cursorStack, setCursorStack] = useState([""]);
    const [nextBefore, setNextBefore] = useState(null);
    const [virtualDaaScore, setVirtualDaaScore] = useState("0");

    const currentBefore = cursorStack[cursorStack.length - 1];

    const loadBlocks = async (beforeCursor = currentBefore) => {
        setLoading(true);
        try {
            const res = await getBlocksList(25, beforeCursor);
            if (res && Array.isArray(res.blocks)) {
                setBlocks(res.blocks);
                setNextBefore(res.nextBefore || null);
                if (res.virtualDaaScore) setVirtualDaaScore(res.virtualDaaScore);
            }
        } catch (_) {
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadBlocks(currentBefore);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentBefore]);

    const goOlder = () => {
        if (!nextBefore) return;
        setCursorStack((prev) => [...prev, nextBefore]);
    };

    const goNewer = () => {
        if (cursorStack.length <= 1) return;
        setCursorStack((prev) => prev.slice(0, -1));
    };

    return (
        <div className="blocks-page">
            <Container className="webpage px-md-4 blocks-page-overview" fluid>
                <div className="block-overview">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 w-100 pb-3 mb-3 border-bottom">
                        <div className="text-start">
                            <h4 className="mb-1 fw-bold d-flex align-items-center gap-2" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                                <FaDiceD20 color="#0784c3" />
                                <span>Blocks</span>
                            </h4>
                            <div className="text-muted small">
                                Network DAA Score: <strong className="text-dark">{numberWithCommas(virtualDaaScore)}</strong> · Page {cursorStack.length}
                            </div>
                        </div>
                        <div className="d-flex align-items-center gap-2">
                            <Button variant="outline-secondary" size="sm" onClick={() => loadBlocks(currentBefore)} disabled={loading}>
                                <FaSyncAlt className={loading ? "rotate me-1" : "me-1"} />
                                Refresh
                            </Button>
                            <Button variant="outline-primary" size="sm" onClick={goNewer} disabled={loading || cursorStack.length <= 1}>
                                ← Newer
                            </Button>
                            <Button variant="outline-primary" size="sm" onClick={goOlder} disabled={loading || !nextBefore}>
                                Older →
                            </Button>
                        </div>
                    </div>

                    {loading && blocks.length === 0 ? (
                        <div className="py-5">
                            <Spinner animation="border" variant="primary" />
                        </div>
                    ) : (
                        <div className="block-overview-content">
                            <table className="styled-table w-100">
                                <thead>
                                    <tr>
                                        <th>Block Hash</th>
                                        <th>Blue Score</th>
                                        <th>DAA Score</th>
                                        <th>Age</th>
                                        <th>Txn</th>
                                        <th>Miner / Recipient</th>
                                        <th className="text-end">Difficulty</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {blocks.map((b) => {
                                        const isAddr = b.minerAddress && b.minerAddress.includes(":");
                                        const shortMiner = isAddr
                                            ? `${b.minerAddress.slice(0, 14)}...${b.minerAddress.slice(-8)}`
                                            : b.minerAddress;
                                        return (
                                            <tr key={b.block_hash}>
                                                <td>
                                                    <div className="d-flex align-items-center gap-2">
                                                        <span className="etherscan-icon-box">Bk</span>
                                                        <Link to={`/blocks/${b.block_hash}`} className="fw-semibold text-decoration-none" style={{ color: "#0784c3" }}>
                                                            {b.block_hash.slice(0, 16)}...
                                                        </Link>
                                                    </div>
                                                </td>
                                                <td>{numberWithCommas(b.blueScore)}</td>
                                                <td>{numberWithCommas(b.daaScore)}</td>
                                                <td className="text-muted" style={{ fontSize: "0.82rem", whiteSpace: "nowrap" }}>
                                                    {moment(parseInt(b.timestamp, 10)).fromNow()}
                                                </td>
                                                <td>
                                                    <span className="etherscan-amount-pill">{b.txCount}</span>
                                                </td>
                                                <td>
                                                    {isAddr ? (
                                                        <Link to={`/addresses/${b.minerAddress}`} className="text-decoration-none" style={{ color: "#0784c3" }} title={b.minerAddress}>
                                                            {shortMiner}
                                                        </Link>
                                                    ) : (
                                                        <span className="text-muted">{shortMiner}</span>
                                                    )}
                                                </td>
                                                <td className="text-end">{b.difficulty}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </Container>
        </div>
    );
};

export default BlocksPage;
