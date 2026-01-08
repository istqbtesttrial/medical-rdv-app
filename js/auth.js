import { DEMO_ACCOUNTS, APP } from "./config.js";

const SESSION_KEY = "rdvmed_session";

export function openLogin(role) {
    const username = prompt(`Identifiant ${role}`);
    const password = prompt("Mot de passe");

    const acc = DEMO_ACCOUNTS[role];
    if (!acc || acc.username !== username || acc.password !== password) {
        alert("Identifiants invalides");
        return;
    }

    const session = {
        role,
        loginAt: Date.now()
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));

    location.href = role === "medecin" ? "medecin.html" : "secretaire.html";
}

export function requireRole(role) {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) location.href = "index.html";

    const session = JSON.parse(raw);
    const ageMin = (Date.now() - session.loginAt) / 60000;

    if (session.role !== role || ageMin > APP.sessionTtlMinutes) {
        sessionStorage.removeItem(SESSION_KEY);
        location.href = "index.html";
    }
}

export function logout() {
    sessionStorage.removeItem(SESSION_KEY);
    location.href = "index.html";
}
