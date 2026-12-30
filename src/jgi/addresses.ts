const resolveAddress = (raw: string | undefined, fallback: string): string => {
    const address = raw || fallback;
    if (address.startsWith("/")) {
        return address;
    }
    const prefix = address.includes("//") ? "" : `${window.location.protocol}//`;
    return `${prefix}${address}`;
};

const apiAddress = resolveAddress(process.env.REACT_APP_API_ADDRESS || process.env.REACT_APP_API_SERVER, "/api");
const explorerAddress = resolveAddress(process.env.REACT_APP_EXPLORER_ADDRESS, window.location.host);
const jioLiveAddress = resolveAddress(process.env.REACT_APP_JIO_LIVE_ADDRESS, "jio.live");

export {
    apiAddress,
    explorerAddress,
    jioLiveAddress,
};
