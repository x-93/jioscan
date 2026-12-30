import { createContext } from "react";

const LiveMetricsContext = createContext({
    metrics: null,
    isConnected: false,
});
LiveMetricsContext.displayName = "LiveMetrics";

export default LiveMetricsContext;
