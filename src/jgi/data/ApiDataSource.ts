import DataSource from "./DataSource";
import {BlockHashById} from "../model/BlockHashById";
import {apiAddress} from "../addresses";
import {BlocksAndEdgesAndHeightGroups} from "../model/BlocksAndEdgesAndHeightGroups";
import {AppConfig} from "../model/AppConfig";
import {packageVersion} from "../version";

export default class ApiDataSource implements DataSource {
    private readonly inFlight = new Map<string, Promise<unknown>>();

    getTickIntervalInMilliseconds = (): number => {
        return 1000;
    };

    getBlocksBetweenHeights = (startHeight: number, endHeight: number): Promise<BlocksAndEdgesAndHeightGroups | void> => {
        return this.fetch(`${apiAddress}/blocksBetweenHeights?startHeight=${startHeight}&endHeight=${endHeight}`);
    };

    getBlockHash = (targetHash: string, heightDifference: number): Promise<BlocksAndEdgesAndHeightGroups | void> => {
        return this.fetch(`${apiAddress}/blockHash?blockHash=${targetHash}&heightDifference=${heightDifference}`);
    };

    getBlockDAAScore = (targetDAAScore: number, heightDifference: number): Promise<BlocksAndEdgesAndHeightGroups | void> => {
        return this.fetch(`${apiAddress}/blockDAAScore?blockDAAScore=${targetDAAScore}&heightDifference=${heightDifference}`);
    };

    getHead = (heightDifference: number): Promise<BlocksAndEdgesAndHeightGroups | void> => {
        return this.fetch(`${apiAddress}/head?heightDifference=${heightDifference}`);
    };

    getBlockHashesByIds = (blockIds: string): Promise<BlockHashById[] | void> => {
        return this.fetch(`${apiAddress}/blockHashesByIds?blockIds=${blockIds}`);
    };

    getAppConfig = (): Promise<AppConfig | void> => {
        return this.fetch<AppConfig>(`${apiAddress}/appConfig`)
            .then(config => {
                if (config) {
                    (config as AppConfig).webVersion = packageVersion;
                }
                return config;
            });
    };

    private fetch = async <T>(url: string): Promise<T | void> => {
        const existing = this.inFlight.get(url);
        if (existing) {
            return existing as Promise<T | void>;
        }

        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 8000);
        const promise = fetch(url, { cache: "no-store", signal: controller.signal })
            .then((response) => (response.ok ? response.json() : undefined))
            .catch(() => undefined)
            .finally(() => {
                window.clearTimeout(timeoutId);
                this.inFlight.delete(url);
            });

        this.inFlight.set(url, promise);
        return promise as Promise<T | void>;
    };
}