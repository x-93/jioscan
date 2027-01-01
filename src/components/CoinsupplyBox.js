import { faCoins } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import moment from 'moment';
import { useContext, useEffect, useState } from "react";
import { numberWithCommas } from "../helper";
import { getCoinSupply, getHalving } from '../jio-api-client';
import { API_SERVER, JIO_UNIT } from "../explorer_constants";
import LiveMetricsContext from "./LiveMetricsContext";


const CBox = () => {
    const [circCoins, setCircCoins] = useState("-");
    const [blockReward, setBlockReward] = useState("-");
    const [halvingDate, setHalvingDate] = useState("-");
    const [halvingAmount, setHalvingAmount] = useState("-");
    const { metrics } = useContext(LiveMetricsContext);

    const initBox = async () => {
        if (localStorage.getItem("cacheCircCoins")) {
            setCircCoins(localStorage.getItem("cacheCircCoins"))
        }

        if (localStorage.getItem("cacheBlockReward")) {
            setBlockReward(localStorage.getItem("cacheBlockReward"))
        }

        if (localStorage.getItem("cacheHalvingDate")) {
            setHalvingDate(localStorage.getItem("cacheHalvingDate"))
        }

        if (localStorage.getItem("cacheHalvingAmount")) {
            setHalvingAmount(localStorage.getItem("cacheHalvingAmount"))
        }


        try {
            const coinSupplyResp = await getCoinSupply();
            if (coinSupplyResp?.circulatingSupply !== undefined) {
                const coins = Math.round(Number(coinSupplyResp.circulatingSupply) / 100000000);
                if (Number.isFinite(coins) && coins >= 0) {
                    setCircCoins(coins);
                    localStorage.setItem("cacheCircCoins", String(coins));
                }
            }
        } catch (_) {}

        getBlockReward();

        getHalving().then((d) => {
            if (d?.nextHalvingTimestamp) {
                setHalvingDate(moment(d.nextHalvingTimestamp * 1000).format("YYYY-MM-DD HH:mm"));
                localStorage.setItem("cacheHalvingDate", moment(d.nextHalvingTimestamp * 1000).format("YYYY-MM-DD HH:mm"));
            }
            if (typeof d?.nextHalvingAmount === "number") {
                setHalvingAmount(d.nextHalvingAmount.toFixed(2));
                localStorage.setItem("cacheHalvingAmount", d.nextHalvingAmount.toFixed(2));
            }
        }).catch(() => {});
    }

    useEffect(() => {
        initBox();

        const updateHalving = setInterval(() => {
            getHalving().then((d) => {
                if (d?.nextHalvingTimestamp) {
                    setHalvingDate(moment(d.nextHalvingTimestamp * 1000).format("YYYY-MM-DD HH:mm"));
                    setHalvingAmount(d.nextHalvingAmount.toFixed(2));
                }
            }).catch(() => {});
        }, 30000);

        return () => {
            clearInterval(updateHalving);
        };
    }, [])

    useEffect(() => {
        if (!metrics) return;
        if (metrics.circulatingSupply !== undefined) {
            const coins = Math.round(Number(metrics.circulatingSupply) / 100000000);
            if (Number.isFinite(coins) && coins >= 0) {
                setCircCoins(coins);
                localStorage.setItem("cacheCircCoins", String(coins));
            }
        }
        if (typeof metrics.blockReward === "number") {
            const br = metrics.blockReward.toFixed(2);
            setBlockReward(br);
            localStorage.setItem("cacheBlockReward", br);
        }
    }, [metrics])

    async function getBlockReward() {
        await fetch(`${API_SERVER}/info/blockreward`)
            .then((response) => response.json())
            .then(d => {
                if (typeof d?.blockreward === "number") {
                    setBlockReward(d.blockreward.toFixed(2))
                    localStorage.setItem("cacheBlockReward", d.blockreward.toFixed(2))
                }
            })
            .catch(err => console.log("Error", err))
    }


    useEffect(() => {
        document.getElementById('coins')?.animate([
            // keyframes
            { opacity: '1' },
            { opacity: '0.6' },
            { opacity: '1' },
        ], {
            // timing options
            duration: 300
        });
    }, [circCoins])


    return <>
        <div className="cardBox mx-0">
            <table style={{ fontSize: "1rem" }}>
                <tr>
                    <td colSpan='2' className="text-center">
                        <div className="card-icon-badge">
                            <FontAwesomeIcon icon={faCoins} />
                        </div>
                    </td>
                </tr>
                <tr>
                    <td colSpan="2" className="text-center">
                        <h3>Coin supply</h3>
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement align-top">
                        Total
                    </td>
                    <td className="">
                        <div id="coins">{numberWithCommas(circCoins)} {JIO_UNIT}
                        </div>
                    </td>
                </tr>
                <tr>
                    <td className="cardBoxElement align-top">Max <span className="approx">(approx.)</span></td>
                    <td className="pt-1">28,700,000,000 {JIO_UNIT}</td>
                </tr>
                <tr>
                    <td className="cardBoxElement align-top">Mined</td>
                    <td className="pt-1">{(circCoins / 28700000000 * 100).toFixed(2)} %</td>
                </tr>
                <tr>
                    <td className="cardBoxElement align-top">Block reward</td>
                    <td className="pt-1">{`${blockReward} ${JIO_UNIT}`}</td>
                </tr>
                <tr>
                    <td className="cardBoxElement align-top">Reward reduction
                        {/* <OverlayTrigger overlay={<Tooltip id="halvinginfo">Here is some information about the chromatic halving..</Tooltip>}>
                            <span>
                            <FaInfoCircle />
                            </span>
                        </OverlayTrigger> */}
                    </td>
                    <td className="pt-1">
                        {halvingDate}<br />
                        <div className="text-end w-100 pe-3 pt-1" style={{ fontSize: "small" }}>to {halvingAmount} {JIO_UNIT}</div>
                    </td>
                </tr>
            </table>
        </div>
    </>
}


export default CBox
