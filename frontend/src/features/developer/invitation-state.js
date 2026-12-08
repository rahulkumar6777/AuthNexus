let invitation = "";

if (window.location.pathname === "/invitation" && window.location.hash) {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) invitation = token;
    window.history.replaceState(window.history.state, "", "/invitation");
}

export const getInvitation = () => invitation;
export const forgetInvitation = () => { invitation = ""; };
