import { App as JgiApp } from "./App";
import { ThemeTypeConst } from "./model/ThemeType";

const defaultParams = {
    interactive: true,
    scale: 1.0,
    theme: ThemeTypeConst.DARK,
};

export default function DagPage() {
    return (
        <div style={{ position: "relative", width: "100%", height: "calc(100vh - 88px)", minHeight: "640px" }}>
            <JgiApp params={defaultParams} />
        </div>
    );
}
