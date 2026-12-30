import { useContext, useEffect, useState } from "react";
import { FaTachometerAlt } from 'react-icons/fa';
import { BPS } from "../explorer_constants";
import { getJiopadInfo } from '../jio-api-client';
import LastBlocksContext from "./LastBlocksContext";
import LiveMetricsContext from "./LiveMetricsContext";


const MarketDataBox = () => {
    const [nodeInfo, setNodeInfo] = useState({});
    const { blocks } = useContext(LastBlocksContext);
    const { metrics } = useContext(LiveMetricsContext);

    const refresh = async () => {
        try {
            const info = await getJiopadInfo();
            if (info) {
                setNodeInfo(info);
            }
        } catch (_) {}
    };

    useEffect(() => {
        refresh();
    }, []);

    useEffect(() => {
        if (!metrics) return;
        setNodeInfo((prev) => ({
            ...prev,
            isUtxoIndexed: metrics.isUtxoIndexed,
            isSynced: metrics.isSynced,
            peerCount: metrics.peerCount,
            serverVersion: metrics.serverVersion,
        }));
    }, [metrics]);

    let tps = "0.00";
    if (Array.isArray(blocks) && blocks.length >= 2) {
        const sorted = [...blocks].sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
        const spanSec = Math.max(1, (Number(sorted[sorted.length - 1].timestamp) - Number(sorted[0].timestamp)) / 1000);
        const totalTx = sorted.reduce((acc, b) => acc + Number(b.txCount || 0), 0);
        tps = (totalTx / spanSec).toFixed(2);
    }

    return <>
        <div className="cardBox mx-0">
            <table>
                <tbody>
                    <tr>
                        <td colSpan='2' className="text-center">
                            <div className="card-icon-badge">
                                <FaTachometerAlt />
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td colSpan="2" className="text-center">
                            <h3>Node & Throughput</h3>
                        </td>
                    </tr>
                    <tr>
                        <td className="cardBoxElement">Target BPS</td>
                        <td className="pt-1">{BPS} BPS</td>
                    </tr>
                    <tr>
                        <td className="cardBoxElement">Live TPS</td>
                        <td className="pt-1">{tps} TPS</td>
                    </tr>
                    <tr>
                        <td className="cardBoxElement">UTXO Index</td>
                        <td className="pt-1">{nodeInfo.isUtxoIndexed ? "Enabled" : "Disabled"}</td>
                    </tr>
                    <tr>
                        <td className="cardBoxElement">Node Sync</td>
                        <td className="pt-1">{nodeInfo.isSynced ? "Synced" : "Syncing"}</td>
                    </tr>
                    <tr>
                        <td className="cardBoxElement">Connected Peers</td>
                        <td className="pt-1">{nodeInfo.peerCount ?? 0}</td>
                    </tr>
                    <tr>
                        <td className="cardBoxElement">Node Version</td>
                        <td className="pt-1">jiopad v{nodeInfo.serverVersion || "0.1.0"}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </>
}


export default MarketDataBox
