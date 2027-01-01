import { useContext, useEffect, useRef, useState } from "react";
import { OverlayTrigger, Tooltip } from "react-bootstrap";
import { BiHide } from "react-icons/bi";
import { FaPause, FaPlay } from 'react-icons/fa';
import { RiMoneyDollarCircleFill } from 'react-icons/ri';
import { JIO_UNIT } from "../explorer_constants";
import { numberWithCommas } from "../helper";
import LastBlocksContext from "./LastBlocksContext";
import { Link } from "react-router-dom";

const TxOverview = (props) => {
    const [tempBlocks, setTempBlocks] = useState([]);
    const [keepUpdating, setKeepUpdating] = useState(true);
    const [ignoreCoinbaseTx, setIgnoreCoinbaseTx] = useState(false);

    const keepUpdatingRef = useRef();
    keepUpdatingRef.current = keepUpdating;

    const { blocks, isConnected } = useContext(LastBlocksContext);

    useEffect(() => {
        if (keepUpdatingRef.current) {
            setTempBlocks(blocks);
        }
    }, [blocks]);

    const toggleCoinbaseTransactions = () => {
        setIgnoreCoinbaseTx(!ignoreCoinbaseTx);
    };

    const rows = [...tempBlocks]
        .sort((a, b) => b.blueScore - a.blueScore)
        .flatMap((block) =>
            (block.txs || []).slice(ignoreCoinbaseTx ? 1 : 0).flatMap((tx) =>
                (tx.outputs || []).map((output, outputIndex) => ({
                    amount: output[1],
                    address: output[0],
                    txId: tx.txId,
                    blockHash: block.block_hash,
                    outputIndex,
                }))
            )
        )
        .filter((v, i, a) =>
            a.findIndex((v2) => {
                const { blockHash: _, ...vWithoutBlockHash } = v;
                const { blockHash: __, ...v2WithoutBlockHash } = v2;
                return JSON.stringify(vWithoutBlockHash) === JSON.stringify(v2WithoutBlockHash);
            }) === i
        )
        .slice(0, props.lines);

    return (
        <div className="block-overview mb-4">
            <div className="d-flex flex-row align-items-center justify-content-between w-100 pb-3 mb-2 border-bottom">
                <div className="d-flex flex-row align-items-center gap-2">
                    {!keepUpdating ? (
                        <FaPlay id="play-button" className="play-button m-0" onClick={() => setKeepUpdating(true)} />
                    ) : (
                        <FaPause id="pause-button" className="play-button m-0" onClick={() => setKeepUpdating(false)} />
                    )}
                    <OverlayTrigger overlay={<Tooltip id="tooltip-kgi">{ignoreCoinbaseTx ? "Show" : "Hide"} coinbase transactions</Tooltip>}>
                        <span>
                            <BiHide
                                className={`mx-1 hide-button ${ignoreCoinbaseTx ? "hide-button-active" : ""}`}
                                onClick={toggleCoinbaseTransactions}
                            />
                        </span>
                    </OverlayTrigger>
                    <h5 className="mb-0 fw-bold d-flex align-items-center gap-2" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                        <RiMoneyDollarCircleFill className={isConnected && keepUpdating ? "rotate" : ""} size="1.2rem" color="#0784c3" />
                        <span>Latest Transactions</span>
                    </h5>
                </div>
                <Link to="/txs" className="etherscan-view-all">View all</Link>
            </div>

            <div className="block-overview-content">
                <table className="styled-table w-100">
                    <thead>
                        <tr>
                            <th>Txn Hash</th>
                            <th>Recipient</th>
                            <th className="text-end">Amount</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((x) => {
                            const isValidAddr = x.address && x.address !== "coinbase" && x.address.includes(":");
                            const shortAddr = isValidAddr
                                ? `${x.address.slice(0, 14)}...${x.address.slice(-8)}`
                                : x.address;
                            return (
                                <tr key={`${x.txId}-${x.outputIndex}-${x.address}`}>
                                    <td>
                                        <div className="d-flex align-items-center gap-2">
                                            <span className="etherscan-icon-box">Tx</span>
                                            <Link
                                                to={`/txs/${x.txId}?blockHash=${x.blockHash}`}
                                                className="fw-semibold text-decoration-none"
                                                style={{ color: "#0784c3" }}
                                            >
                                                {x.txId.slice(0, 12)}...
                                            </Link>
                                        </div>
                                    </td>
                                    <td>
                                        {isValidAddr ? (
                                            <Link
                                                to={`/addresses/${x.address}`}
                                                className="text-decoration-none"
                                                style={{ color: "#0784c3" }}
                                                title={x.address}
                                            >
                                                {shortAddr}
                                            </Link>
                                        ) : (
                                            <span className="text-muted">{shortAddr || "coinbase"}</span>
                                        )}
                                    </td>
                                    <td className="text-end">
                                        <span className="etherscan-amount-pill">
                                            {numberWithCommas(x.amount / 100000000)} {JIO_UNIT}
                                        </span>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default TxOverview;
