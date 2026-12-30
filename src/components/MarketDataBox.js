import { useContext, useEffect, useState } from "react";
import { FaTachometerAlt } from 'react-icons/fa';
import { BPS, JIO_UNIT } from "../explorer_constants";
import { numberWithCommas } from "../helper";
import { getCoinSupply, getJiopadInfo } from '../jio-api-client';
import LastBlocksContext from "./LastBlocksContext";
import MempoolContext from "./MempoolContext";


const MarketDataBox = () => {
    const [maxSupply, setMaxSupply] = useState("-");
    const [nodeInfo, setNodeInfo] = useState({});
    const { blocks } = useContext(LastBlocksContext);
    const { mempool } = useContext(MempoolContext);

    const refresh = async () => {
        try {
            const [supply, info] = await Promise.all([getCoinSupply(), getJiopadInfo()]);
            if (supply && supply.maxSupply) {
                setMaxSupply(numberWithCommas(Math.round(parseFloat(supply.maxSupply) / 100000000)));
            }
            if (info) {
                setNodeInfo(info);
            }
        } catch (_) {}
    };

    useEffect(() => {
        refresh();
        const t = setInterval(refresh, 3000);
        return () => clearInterval(t);
    }, []);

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
                        <td colSpan='2' className="text-center" style={{ "fontSize": "3.8rem" }}>
                            <FaTachometerAlt style={{ transform: "translateY(-10px)" }} />
                            <div id="light1" className="cardLight" />
                        </td>
                    </tr>
                    <tr>
                        <td colSpan="2" className="text-center">
                            <h3>Network Stats</h3>
                        </td>
                    </tr>
                    <tr>
                        <td className="cardBoxElement">Max Supply</td>
                        <td className="pt-1">{maxSupply} {JIO_UNIT}</td>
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
                        <td className="cardBoxElement">Mempool</td>
                        <td className="pt-1">{mempool ?? nodeInfo.mempoolSize ?? 0} txs</td>
                    </tr>
                    <tr>
                        <td className="cardBoxElement">UTXO Index</td>
                        <td className="pt-1">{nodeInfo.isUtxoIndexed ? "Enabled" : "Disabled"}</td>
                    </tr>
                    <tr>
                        <td className="cardBoxElement">Node Sync</td>
                        <td className="pt-1">{nodeInfo.isSynced ? "Synced" : "Syncing"} (v{nodeInfo.serverVersion || "0.1.0"})</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </>
}


export default MarketDataBox
