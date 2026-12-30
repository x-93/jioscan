import { App as JgiApp, dag } from "./App";
import { ThemeTypeConst } from "./model/ThemeType";
import { setTheme } from "./dag/Theme";
import { updateTheme } from "./dag/EdgeSprite";

const defaultParams = {
    interactive: true,
    scale: 0.4,
    theme: ThemeTypeConst.LIGHT,
};

setTheme(defaultParams.theme);
updateTheme();
dag.setInteractive(defaultParams.interactive);
dag.setInitialScale(defaultParams.scale);

export default function DagPage() {
    return (
        <div style={{ position: "relative", width: "100%", height: "calc(100vh - 88px)", minHeight: "640px" }}>
            <JgiApp params={defaultParams} />
        </div>
    );
}
