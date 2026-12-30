import { faDiagramProject } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import moment from "moment";
import { useContext, useEffect, useState } from "react";
import { getBlockdagInfo, getFeeEstimate, getHashrate, getHashrateMax } from '../jio-api-client';
import { numberWithCommas } from "../helper";
import { JIO_UNIT } from "../explorer_constants";
import MempoolContext from "./MempoolContext";
import LiveMetricsContext from "./LiveMetricsContext";


const BlockDAGBox = () => {

    const [virtualDaaScore, setVirtualDaaScore] = useState(localStorage.getItem("cacheVirtualDaaScore") || "");
    const [hashrate, setHashrate] = useState(Number(localStorage.getItem("cacheHashrate") || 0));
    const [mempoolView, setMempoolView] = useState(0);
    const [maxHashrate, setMaxHashrate] = useState(Number(localStorage.getItem("cacheHashrateMax") || 0));
    const [maxHashrateTimestamp, setMaxHashrateTimestamp] = useState(localStorage.getItem("cacheMaxHashrateTimestamp"));
    const [feerate, setFeerate] = useState(Number(localStorage.getItem("feerate") || 1));
    const { mempool } = useContext(MempoolContext);
    const { metrics } = useContext(LiveMetricsContext);

    const initBox = async () => {
        const [dagRes, hashRes, maxRes, feeRes] = await Promise.allSettled([
            getBlockdagInfo(),
            getHashrate(),
            getHashrateMax(),
            getFeeEstimate(),
        ]);

        if (dagRes.status === "fulfilled" && dagRes.value?.virtualDaaScore) {
            setVirtualDaaScore(dagRes.value.virtualDaaScore);
            localStorage.setItem("cacheVirtualDaaScore", dagRes.value.virtualDaaScore);
        }
        if (hashRes.status === "fulfilled" && typeof hashRes.value?.hashrate === "number") {
            const h = hashRes.value.hashrate * 1e12;
            setHashrate(h);
            localStorage.setItem("cacheHashrate", String(h));
        }
        if (maxRes.status === "fulfilled" && typeof maxRes.value?.hashrate === "number") {
            const mh = maxRes.value.hashrate * 1e12;
            setMaxHashrate(mh);
            localStorage.setItem("cacheHashrateMax", String(mh));
            if (maxRes.value.blockheader?.timestamp) {
                setMaxHashrateTimestamp(maxRes.value.blockheader.timestamp);
                localStorage.setItem("cacheMaxHashrateTimestamp", maxRes.value.blockheader.timestamp);
            }
        }
        if (feeRes.status === "fulfilled" && feeRes.value?.normalBuckets?.[0]) {
            setFeerate(feeRes.value.normalBuckets[0].feerate);
            localStorage.setItem("feerate", String(feeRes.value.normalBuckets[0].feerate));
        }
    }

    useEffect(() => {
        initBox();
        const updateMaxInterval = setInterval(async () => {
            try {
                const hashrateMax = await getHashrateMax();
                if (typeof hashrateMax?.hashrate === "number") {
                    const mh = hashrateMax.hashrate * 1e12;
                    setMaxHashrate(mh);
                    localStorage.setItem("cacheHashrateMax", String(mh));
                    if (hashrateMax.blockheader?.timestamp) {
                        setMaxHashrateTimestamp(hashrateMax.blockheader.timestamp);
                    }
                }
            } catch (_) {}
        }, 15000);

        return () => {
            clearInterval(updateMaxInterval);
        }
    }, [])

    useEffect(() => {
        if (!metrics) return;
        if (metrics.virtualDaaScore) {
            setVirtualDaaScore(metrics.virtualDaaScore);
            localStorage.setItem("cacheVirtualDaaScore", metrics.virtualDaaScore);
        }
        if (typeof metrics.hashrate === "number") {
            const h = metrics.hashrate * 1e12;
            setHashrate(h);
            localStorage.setItem("cacheHashrate", String(h));
            if (h > maxHashrate) {
                setMaxHashrate(h);
                setMaxHashrateTimestamp(Date.now());
            }
        }
        if (typeof metrics.feerateNormal === "number") {
            setFeerate(metrics.feerateNormal);
            localStorage.setItem("feerate", String(metrics.feerateNormal));
        }
    }, [metrics])


    useEffect(() => {
        // slowly in- or decrease
        let start = mempoolView;
        let end = mempool;
        let steps = 5;
        let stepSize = (end - start) / (steps - 1);
        let stepsArr = Array.from({ length: steps }, (_, i) => Math.floor(start + i * stepSize));
        var cnt = 0
        var updaterInterval = setInterval(() => {
            // console.log(stepsArr)
            setMempoolView(stepsArr[cnt])

            if (++cnt === stepsArr.length) {
                clearInterval(updaterInterval)
            }
        }, 5)
    }, [mempool])

    useEffect(() => {
        document.getElementById('feerate')?.animate([
            { opacity: '1' },
            { opacity: '0.6' },
            { opacity: '1' },
        ], { duration: 300 });
        document.getElementById('feerateReg')?.animate([
            { opacity: '1' },
            { opacity: '0.6' },
            { opacity: '1' },
        ], { duration: 300 });
    }, [feerate])


    useEffect(() => {
        document.getElementById('virtualDaaScore')?.animate([
            { opacity: '1' },
            { opacity: '0.6' },
            { opacity: '1' },
        ], { duration: 300 });
    }, [virtualDaaScore])

    useEffect(() => {
        document.getElementById('hashrate')?.animate([
            { opacity: '1' },
            { opacity: '0.6' },
            { opacity: '1' },
        ], { duration: 300 });
    }, [hashrate])


    function hashrateToStr(inHashrate) {
        if (inHashrate < 1000) {
            return `${(inHashrate / 1).toFixed(2)} H/s`
        } else if (inHashrate < 1000 * 1000) {
            return `${(inHashrate / 1000).toFixed(2)} KH/s`
        } else if (inHashrate < 1000 * 1000 * 1000) {
            return `${(inHashrate / 1000 / 1000).toFixed(2)} MH/s`
        } else if (inHashrate < 1000 * 1000 * 1000 * 1000) {
            return `${(inHashrate / 1000 / 1000 / 1000).toFixed(2)} GH/s`
        } else if (inHashrate < 1000 * 1000 * 1000 * 1000 * 1000) {
            return `${(inHashrate / 1000 / 1000 / 1000 / 1000).toFixed(2)} TH/s`
        } else if (inHashrate < 1000 * 1000 * 1000 * 1000 * 1000 * 1000) {
            return `${(inHashrate / 1000 / 1000 / 1000 / 1000 / 1000).toFixed(2)} PH/s`
        } else {
            return `${(inHashrate / 1000 / 1000 / 1000 / 1000 / 1000 / 1000).toFixed(2)} EH/s`
        }
    }

    return <>
        <div className="cardBox mx-0">
            <table style={{ fontSize: "1rem" }}>
                <tr>
                    <td colSpan='2' className="text-center">
                        <div className="card-icon-badge">
                            <FontAwesomeIcon icon={faDiagramProject} />
                        </div>
                    </td>
                </tr>
                <tr>
                    <td colSpan="2" className="text-center">
                        <h3>NETWORK INFO</h3>
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement">
                        Network name
                    </td>
                    <td className="pt-1 text-nowrap">
                        JIO {process.env.REACT_APP_NETWORK.toUpperCase()}
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement">
                        Virtual DAA Score
                    </td>
                    <td className="pt-1 align-top" id="virtualDaaScore">
                        {numberWithCommas(virtualDaaScore)}
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement">
                        Hashrate
                    </td>
                    <td className="pt-1" id="hashrate">
                        {hashrateToStr(hashrate)}
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement">
                        Max Hashrate
                    </td>
                    <td className="pt-1" id="maxHashrate">
                        {hashrateToStr(maxHashrate)}
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement">Max Hashrate Time</td>
                    <td className="pt-1">
                        <div
                            className="text-start w-100 pe-3 pt-1"
                        >
                            {maxHashrateTimestamp &&
                                moment(maxHashrateTimestamp).format("YYYY-MM-DD HH:mm")}
                        </div>
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement">
                        Mempool size
                    </td>
                    <td className="pt-1" id="mempool">
                        {numberWithCommas(mempoolView)}
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement">
                        Current Normal Fee
                    </td>
                    <td className="pt-1" id="feerate">
                        {feerate} Sompi / gram
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement">
                        Fee for regular TX
                    </td>
                    <td className="pt-1" id="feerateReg">
                        ≈ {feerate > 300 ? (feerate * 3165 / 100000000).toFixed(2) : (feerate * 3165 / 100000000)} {JIO_UNIT}
                    </td>
                </tr>
            </table>
        </div>
    </>
}


export default BlockDAGBox;
