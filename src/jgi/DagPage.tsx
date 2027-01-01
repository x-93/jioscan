import { useState } from "react";
import { Link } from "react-router-dom";
import { App as JgiApp, dag } from "./App";
import { ThemeTypeConst } from "./model/ThemeType";
import { setTheme } from "./dag/Theme";
import { updateTheme } from "./dag/EdgeSprite";

const defaultParams = {
    interactive: true,
    scale: 0.8,
    theme: ThemeTypeConst.LIGHT,
};

setTheme(defaultParams.theme);
updateTheme();
dag.setInteractive(defaultParams.interactive);
dag.setInitialScale(defaultParams.scale);

export default function DagPage() {
    const [dagTheme, setDagTheme] = useState(defaultParams.theme);

    const toggleTheme = () => {
        const nextTheme = dagTheme === ThemeTypeConst.LIGHT ? ThemeTypeConst.DARK : ThemeTypeConst.LIGHT;
        setDagTheme(nextTheme);
        setTheme(nextTheme);
        updateTheme();
        dag.resize();
    };

    return (
        <div
            style={{
                position: "relative",
                width: "100%",
                height: "100vh",
                minHeight: "640px",
                background: dagTheme === ThemeTypeConst.DARK ? "#0f172a" : "#f8fafc",
                overflow: "hidden",
            }}
        >
            <div
                style={{
                    position: "absolute",
                    top: "14px",
                    left: "16px",
                    zIndex: 10,
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "6px 12px",
                    borderRadius: "999px",
                    background: dagTheme === ThemeTypeConst.DARK ? "rgba(15, 23, 42, 0.82)" : "rgba(255, 255, 255, 0.88)",
                    backdropFilter: "blur(8px)",
                    border: dagTheme === ThemeTypeConst.DARK ? "1px solid rgba(148, 163, 184, 0.25)" : "1px solid #e2e8f0",
                    boxShadow: "0 4px 14px rgba(15, 23, 42, 0.08)",
                    fontSize: "12px",
                    fontWeight: 600,
                    color: dagTheme === ThemeTypeConst.DARK ? "#e2e8f0" : "#0f172a",
                }}
            >
                <Link
                    to="/"
                    style={{
                        color: "inherit",
                        textDecoration: "none",
                        opacity: 0.85,
                    }}
                >
                    ← Explorer
                </Link>
                <span style={{ opacity: 0.35 }}>|</span>
                <span
                    style={{
                        width: "8px",
                        height: "8px",
                        borderRadius: "50%",
                        background: "#059669",
                        boxShadow: "0 0 8px #059669",
                    }}
                />
                <span>Live BlockDAG</span>
                <span style={{ opacity: 0.45 }}>•</span>
                <span style={{ fontWeight: 500, opacity: 0.75 }}>Click any block to inspect</span>
                <button
                    type="button"
                    onClick={toggleTheme}
                    style={{
                        marginLeft: "4px",
                        padding: "2px 8px",
                        borderRadius: "999px",
                        border: "1px solid rgba(148, 163, 184, 0.35)",
                        background: "transparent",
                        color: "inherit",
                        fontSize: "11px",
                        fontWeight: 600,
                        cursor: "pointer",
                    }}
                >
                    {dagTheme === ThemeTypeConst.DARK ? "Light" : "Dark"}
                </button>
            </div>
            <JgiApp params={{ ...defaultParams, theme: dagTheme }} />
        </div>
    );
}
