import moment from "moment";
import { useContext, useEffect, useRef, useState } from "react";
import { FaDiceD20, FaPause, FaPlay } from 'react-icons/fa';
import LastBlocksContext from "./LastBlocksContext";
import { Link } from "react-router-dom";

const BlockOverview = (props) => {
    const { blocks, isConnected } = useContext(LastBlocksContext);
    const [tempBlocks, setTempBlocks] = useState([]);
    const [keepUpdating, setKeepUpdating] = useState(true);

    const keepUpdatingRef = useRef();
    keepUpdatingRef.current = keepUpdating;

    useEffect(() => {
        if (keepUpdatingRef.current) {
            setTempBlocks(blocks);
        }
    }, [blocks]);

    return (
        <div className="block-overview">
            <div className="d-flex flex-row align-items-center justify-content-between w-100 pb-3 mb-2 border-bottom">
                <div className="d-flex flex-row align-items-center gap-2">
                    {!keepUpdating ? (
                        <FaPlay id="play-button" className="play-button m-0" onClick={() => setKeepUpdating(true)} />
                    ) : (
                        <FaPause id="pause-button" className="play-button m-0" onClick={() => setKeepUpdating(false)} />
                    )}
                    <h5 className="mb-0 fw-bold d-flex align-items-center gap-2" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                        <FaDiceD20 className={isConnected && keepUpdating ? "rotate" : ""} size="1.15rem" color="#0784c3" />
                        <span>Latest Blocks</span>
                    </h5>
                </div>
                <Link to="/blocks" className="etherscan-view-all">View all</Link>
            </div>

            <div className="block-overview-content">
                <table className="styled-table w-100">
                    <thead>
                        <tr>
                            <th>Block</th>
                            {!props.small && <th>BlueScore</th>}
                            <th>TXs</th>
                            <th>Age</th>
                        </tr>
                    </thead>
                    <tbody>
                        {[...tempBlocks]
                            .sort((a, b) => b.blueScore - a.blueScore)
                            .slice(0, props.lines)
                            .map((x) => (
                                <tr key={x.block_hash}>
                                    <td>
                                        <div className="d-flex align-items-center gap-2">
                                            <span className="etherscan-icon-box">Bk</span>
                                            <div className="d-flex flex-column text-start">
                                                <Link to={`/blocks/${x.block_hash}`} className="fw-semibold text-decoration-none" style={{ color: "#0784c3" }}>
                                                    {x.block_hash.slice(0, 14)}...
                                                </Link>
                                                <span className="text-muted" style={{ fontSize: "0.75rem" }}>
                                                    Score {x.blueScore}
                                                </span>
                                            </div>
                                        </div>
                                    </td>
                                    {!props.small && <td>{x.blueScore}</td>}
                                    <td>
                                        <span className="etherscan-amount-pill">{x.txCount} tx</span>
                                    </td>
                                    <td className="text-muted" style={{ fontSize: "0.8rem", whiteSpace: "nowrap" }}>
                                        {moment(parseInt(x.timestamp, 10)).fromNow()}
                                    </td>
                                </tr>
                            ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default BlockOverview;
