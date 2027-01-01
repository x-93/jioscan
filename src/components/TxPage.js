import moment from "moment";
import { useEffect, useState } from "react";
import { Button, Container, Spinner } from "react-bootstrap";
import { BiHide } from "react-icons/bi";
import { FaSyncAlt } from "react-icons/fa";
import { RiMoneyDollarCircleFill } from "react-icons/ri";
import { Link } from "react-router-dom";
import { JIO_UNIT } from "../explorer_constants";
import { numberWithCommas } from "../helper";
import { getTransactionsList } from "../jio-api-client";

const TxPage = () => {
    const [txs, setTxs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [hideCoinbase, setHideCoinbase] = useState(false);
    const [cursorStack, setCursorStack] = useState([""]);
    const [nextBefore, setNextBefore] = useState(null);

    const currentBefore = cursorStack[cursorStack.length - 1];

    const loadTxs = async (beforeCursor = currentBefore) => {
        setLoading(true);
        try {
            const res = await getTransactionsList(30, beforeCursor);
            if (res && Array.isArray(res.transactions)) {
                setTxs(res.transactions);
                setNextBefore(res.nextBefore || null);
            }
        } catch (_) {
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadTxs(currentBefore);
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

    const visibleTxs = hideCoinbase ? txs.filter((t) => !t.is_coinbase) : txs;

    return (
        <div className="blocks-page">
            <Container className="webpage px-md-4 blocks-page-overview" fluid>
                <div className="block-overview">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 w-100 pb-3 mb-3 border-bottom">
                        <div className="text-start">
                            <h4 className="mb-1 fw-bold d-flex align-items-center gap-2" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                                <RiMoneyDollarCircleFill color="#0784c3" />
                                <span>Transactions</span>
                            </h4>
                            <div className="text-muted small">
                                Showing {visibleTxs.length} transactions · Page {cursorStack.length}
                            </div>
                        </div>
                        <div className="d-flex flex-wrap align-items-center gap-2">
                            <Button
                                variant={hideCoinbase ? "primary" : "outline-secondary"}
                                size="sm"
                                onClick={() => setHideCoinbase(!hideCoinbase)}
                            >
                                <BiHide className="me-1" />
                                {hideCoinbase ? "Show Coinbase" : "Hide Coinbase"}
                            </Button>
                            <Button variant="outline-secondary" size="sm" onClick={() => loadTxs(currentBefore)} disabled={loading}>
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

                    {loading && txs.length === 0 ? (
                        <div className="py-5">
                            <Spinner animation="border" variant="primary" />
                        </div>
                    ) : (
                        <div className="block-overview-content">
                            <table className="styled-table w-100">
                                <thead>
                                    <tr>
                                        <th>Txn Hash</th>
                                        <th>Block</th>
                                        <th>Age</th>
                                        <th>Type</th>
                                        <th>Recipient</th>
                                        <th className="text-end">Value</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleTxs.map((t) => {
                                        const primaryOut = t.outputs && t.outputs[0];
                                        const addr = primaryOut ? primaryOut.address : "coinbase";
                                        const isAddr = addr && addr !== "coinbase" && addr.includes(":");
                                        const shortAddr = isAddr ? `${addr.slice(0, 14)}...${addr.slice(-8)}` : addr;
                                        return (
                                            <tr key={`${t.transaction_id}-${t.block_hash}`}>
                                                <td>
                                                    <div className="d-flex align-items-center gap-2">
                                                        <span className="etherscan-icon-box">Tx</span>
                                                        <Link
                                                            to={`/txs/${t.transaction_id}?blockHash=${t.block_hash}`}
                                                            className="fw-semibold text-decoration-none"
                                                            style={{ color: "#0784c3" }}
                                                        >
                                                            {t.transaction_id.slice(0, 14)}...
                                                        </Link>
                                                    </div>
                                                </td>
                                                <td>
                                                    <Link to={`/blocks/${t.block_hash}`} className="text-decoration-none" style={{ color: "#0784c3" }}>
                                                        {t.block_hash.slice(0, 12)}...
                                                    </Link>
                                                </td>
                                                <td className="text-muted" style={{ fontSize: "0.82rem", whiteSpace: "nowrap" }}>
                                                    {moment(parseInt(t.block_time, 10)).fromNow()}
                                                </td>
                                                <td>
                                                    <span className="etherscan-amount-pill">
                                                        {t.is_coinbase ? "Coinbase" : `${t.inputs_count} in → ${t.outputs_count} out`}
                                                    </span>
                                                </td>
                                                <td>
                                                    {isAddr ? (
                                                        <Link to={`/addresses/${addr}`} className="text-decoration-none" style={{ color: "#0784c3" }} title={addr}>
                                                            {shortAddr}
                                                        </Link>
                                                    ) : (
                                                        <span className="text-muted">{shortAddr}</span>
                                                    )}
                                                </td>
                                                <td className="text-end">
                                                    <span className="etherscan-amount-pill">
                                                        {numberWithCommas(t.total_output / 100000000)} {JIO_UNIT}
                                                    </span>
                                                </td>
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

export default TxPage;
