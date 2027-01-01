import { API_SERVER } from "./explorer_constants";

const API_BASE = API_SERVER + "/";
const fetchJson = (url, options = {}) =>
    fetch(url, { cache: "no-store", ...options }).then((response) => response.json());

export async function getBlock(hash) {
    return fetchJson(`${API_BASE}blocks/${hash}?includeColor=true`);
}

export async function getBlocksList(limit = 25, before = "") {
    const q = before ? `&before=${encodeURIComponent(before)}` : "";
    return fetchJson(`${API_BASE}blocks?limit=${limit}${q}`);
}

export async function getTransactionsList(limit = 25, before = "") {
    const q = before ? `&before=${encodeURIComponent(before)}` : "";
    return fetchJson(`${API_BASE}transactions?limit=${limit}${q}`);
}

export async function getTransaction(hash, blockHash) {
    const queryParams = blockHash ? `?blockHash=${blockHash}` : '';
    return fetchJson(`${API_BASE}transactions/${hash}${queryParams}`);
}

export async function getBlockdagInfo() {
    return fetchJson(`${API_BASE}info/blockdag`);
}

export async function getJiopadInfo() {
    return fetchJson(`${API_BASE}info/jiopad`);
}

export async function getHashrate() {
    return fetchJson(`${API_BASE}info/hashrate`);
}

export async function getHashrateMax() {
    return fetchJson(`${API_BASE}info/hashrate/max`);
}

export async function getFeeEstimate() {
    return fetchJson(`${API_BASE}info/fee-estimate`);
}

export async function getCoinSupply() {
    return fetchJson(`${API_BASE}info/coinsupply`);
}

export async function getAddressBalance(addr) {
    const data = await fetchJson(`${API_BASE}addresses/${addr}/balance`);
    return data.balance;
}


export async function getAddressTxCount(addr) {
    return fetchJson(`${API_BASE}addresses/${addr}/transactions-count`);
}


export async function getAddressUtxos(addr) {
    return fetchJson(`${API_BASE}addresses/${addr}/utxos`);
}

export async function getAddressName(addr) {
    return fetchJson(`${API_BASE}addresses/${addr}/name`);
}


export async function getHalving() {
    return fetchJson(`${API_BASE}info/halving`);
}

export async function getTransactionsFromAddress(addr, limit = 20, offset = 0) {
    return fetchJson(`${API_BASE}addresses/${addr}/full-transactions?limit=${limit}&offset=${offset}`, {
        headers: { 'content-type': 'application/json' },
        method: "GET"
    });
}


export async function getTransactions(tx_list, inputs, outputs) {
    return fetchJson(`${API_BASE}transactions/search`, {
        headers: { 'content-type': 'application/json' },
        method: "POST",
        body: JSON.stringify({ "transactionIds": tx_list })
    });
}

