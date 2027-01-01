import { FormEvent, useEffect, useState } from "react";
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
    const [jumpQuery, setJumpQuery] = useState("");
    const [isTracking, setIsTracking] = useState(true);
    const [jumpError, setJumpError] = useState("");

    const isDark = dagTheme === ThemeTypeConst.DARK;

    useEffect(() => {
        dag.setIsTrackingChangedListener((tracking) => {
            setIsTracking(tracking);
        });
    }, []);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement)?.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA") return;

            if (e.code === "Space") {
                e.preventDefault();
                if (isTracking) {
                    dag.setStateTrackCurrent();
                } else {
                    dag.setStateTrackHead();
                }
            } else if (e.key === "Escape" && !isTracking) {
                dag.setStateTrackHead();
            } else if (e.key === "+" || e.key === "=") {
                dag.zoomOut();
            } else if (e.key === "-") {
                dag.zoomIn();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [isTracking]);

    const toggleTheme = () => {
        const nextTheme = isDark ? ThemeTypeConst.LIGHT : ThemeTypeConst.DARK;
        setDagTheme(nextTheme);
        setTheme(nextTheme);
        updateTheme();
        dag.resize();
    };

    const handleJump = (e: FormEvent) => {
        e.preventDefault();
        const v = jumpQuery.trim();
        if (!v) return;

        if (/^[0-9a-fA-F]{64}$/.test(v)) {
            setJumpError("");
            dag.setStateTrackTargetHash(v.toLowerCase());
            setJumpQuery("");
        } else if (/^\d+$/.test(v)) {
            setJumpError("");
            dag.setStateTrackTargetDAAScore(Number(v));
            setJumpQuery("");
        } else {
            setJumpError("Enter 64-char block hash or DAA score");
        }
    };

    const surfaceBg = isDark ? "rgba(15, 23, 42, 0.86)" : "rgba(255, 255, 255, 0.92)";
    const surfaceBorder = isDark ? "1px solid rgba(148, 163, 184, 0.25)" : "1px solid #dee2e6";
    const surfaceColor = isDark ? "#e2e8f0" : "#212529";

    return (
        <div
            style={{
                position: "relative",
                width: "100%",
                height: "100vh",
                minHeight: "640px",
                background: isDark ? "#0f172a" : "#f8f9fa",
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
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: "10px",
                    padding: "6px 12px",
                    borderRadius: "12px",
                    background: surfaceBg,
                    backdropFilter: "blur(8px)",
                    border: surfaceBorder,
                    boxShadow: "0 4px 16px rgba(15, 23, 42, 0.08)",
                    fontSize: "12px",
                    fontWeight: 600,
                    color: surfaceColor,
                }}
            >
                <Link
                    to="/"
                    style={{
                        color: "#0784c3",
                        textDecoration: "none",
                        fontWeight: 700,
                    }}
                >
                    ← Explorer
                </Link>
                <span style={{ opacity: 0.3 }}>|</span>
                <span
                    style={{
                        width: "8px",
                        height: "8px",
                        borderRadius: "50%",
                        background: isTracking ? "#059669" : "#d97706",
                        boxShadow: isTracking ? "0 0 8px #059669" : "none",
                    }}
                />
                <span>{isTracking ? "Live BlockDAG" : "Paused"}</span>
                {!isTracking && (
                    <button
                        type="button"
                        onClick={() => dag.setStateTrackHead()}
                        style={{
                            padding: "2px 8px",
                            borderRadius: "999px",
                            border: "none",
                            background: "#0784c3",
                            color: "#ffffff",
                            fontSize: "11px",
                            fontWeight: 600,
                            cursor: "pointer",
                        }}
                    >
                        Resume Live
                    </button>
                )}
                <form onSubmit={handleJump} style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                    <input
                        type="text"
                        value={jumpQuery}
                        onChange={(e) => {
                            setJumpQuery(e.target.value);
                            if (jumpError) setJumpError("");
                        }}
                        placeholder="Jump to hash or DAA..."
                        style={{
                            width: "165px",
                            padding: "3px 8px",
                            borderRadius: "6px",
                            border: jumpError ? "1px solid #dc2626" : surfaceBorder,
                            background: isDark ? "rgba(30, 41, 59, 0.9)" : "#f8f9fa",
                            color: surfaceColor,
                            fontSize: "11px",
                            outline: "none",
                        }}
                    />
                    <button
                        type="submit"
                        style={{
                            padding: "3px 8px",
                            borderRadius: "6px",
                            border: surfaceBorder,
                            background: isDark ? "rgba(51, 65, 85, 0.8)" : "#ffffff",
                            color: surfaceColor,
                            fontSize: "11px",
                            fontWeight: 600,
                            cursor: "pointer",
                        }}
                    >
                        Go
                    </button>
                </form>
                <button
                    type="button"
                    onClick={toggleTheme}
                    style={{
                        padding: "3px 8px",
                        borderRadius: "999px",
                        border: surfaceBorder,
                        background: "transparent",
                        color: "inherit",
                        fontSize: "11px",
                        fontWeight: 600,
                        cursor: "pointer",
                    }}
                >
                    {isDark ? "Light" : "Dark"}
                </button>
                {jumpError && (
                    <span style={{ color: "#dc2626", fontSize: "11px", fontWeight: 500 }}>
                        {jumpError}
                    </span>
                )}
            </div>

            <div
                style={{
                    position: "absolute",
                    bottom: "14px",
                    left: "16px",
                    zIndex: 10,
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: "12px",
                    padding: "6px 12px",
                    borderRadius: "10px",
                    background: surfaceBg,
                    backdropFilter: "blur(8px)",
                    border: surfaceBorder,
                    boxShadow: "0 4px 14px rgba(15, 23, 42, 0.06)",
                    fontSize: "11px",
                    fontWeight: 500,
                    color: surfaceColor,
                }}
            >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                    <span style={{ width: "9px", height: "9px", borderRadius: "2px", background: "#0784c3" }} />
                    VSPC Chain
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                    <span style={{ width: "9px", height: "9px", borderRadius: "2px", background: "#94a3b8" }} />
                    Side Block
                </span>
                <span style={{ opacity: 0.75 }}>Click block to inspect · Space: Pause/Live · +/-: Zoom</span>
            </div>

            <JgiApp params={{ ...defaultParams, theme: dagTheme }} />
        </div>
    );
}
