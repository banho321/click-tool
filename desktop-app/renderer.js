document.addEventListener('DOMContentLoaded', () => {
    // --- State ---
    let currentUser = null; // { userId, username, balance }

    // --- Element Selectors ---
    // Auth
    const authSection = document.getElementById('authSection');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const loginButton = document.getElementById('loginButton');
    const registerButton = document.getElementById('registerButton');
    const authStatus = document.getElementById('authStatus');

    // Main App
    const mainAppSection = document.getElementById('mainAppSection');
    const welcomeUser = document.getElementById('welcomeUser');
    const thitBalance = document.getElementById('thitBalance');

    // Account Management
    const fbAccountList = document.getElementById('fbAccountList');
    const addAccountButton = document.getElementById('addAccountButton');
    const accountSelector = document.getElementById('accountSelector');

    // Actions
    const postUrlInput = document.getElementById('postUrl');
    const likeButton = document.getElementById('likeButton');
    const commentContentInput = document.getElementById('commentContent');
    const commentButton = document.getElementById('commentButton');
    const shareButton = document.getElementById('shareButton');
    const status = document.getElementById('status');

    const BACKEND_URL = 'http://localhost:3000';

    // --- Authentication ---
    registerButton.addEventListener('click', async () => {
        const [username, password] = [usernameInput.value, passwordInput.value];
        handleAuth(`${BACKEND_URL}/api/register`, { username, password }, 'Registration successful! Please log in.');
    });

    loginButton.addEventListener('click', async () => {
        const [username, password] = [usernameInput.value, passwordInput.value];
        const result = await handleAuth(`${BACKEND_URL}/api/login`, { username, password });
        if (result) {
            currentUser = { userId: result.userId, username: result.username, balance: result.thit_balance };
            showMainApp();
            await refreshFacebookAccounts();
        }
    });

    async function handleAuth(url, body, successMessage = null) {
        authStatus.textContent = '';
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            if (successMessage) {
                authStatus.textContent = successMessage;
                authStatus.style.color = 'green';
            }
            return result;
        } catch (error) {
            authStatus.textContent = `Error: ${error.message}`;
            authStatus.style.color = 'red';
            return null;
        }
    }

    // --- Facebook Account Management ---
    addAccountButton.addEventListener('click', async () => {
        status.textContent = 'Opening Facebook login window... Please log in and click OK.';
        const result = await window.electronAPI.addFacebookAccount();
        if (result.success) {
            status.textContent = 'Saving account session...';
            await fetch(`${BACKEND_URL}/api/facebook/add`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: currentUser.userId,
                    facebookUsername: result.username,
                    sessionCookies: result.cookies
                })
            });
            await refreshFacebookAccounts();
            status.textContent = 'Facebook account added successfully!';
        } else {
            status.textContent = `Failed to add account: ${result.message}`;
        }
    });

    async function refreshFacebookAccounts() {
        fbAccountList.innerHTML = '';
        accountSelector.innerHTML = '';
        const accounts = await window.electronAPI.getFacebookAccounts(currentUser.userId);
        if (accounts.length === 0) {
            fbAccountList.innerHTML = '<li>No accounts added yet.</li>';
            accountSelector.innerHTML = '<option>Please add an account first</option>';
            return;
        }
        accounts.forEach(acc => {
            // Populate the list
            const li = document.createElement('li');
            li.textContent = acc.facebook_username;
            const deleteBtn = document.createElement('button');
            deleteBtn.textContent = 'Delete';
            deleteBtn.className = 'btn-danger';
            deleteBtn.onclick = async () => {
                await window.electronAPI.deleteFacebookAccount(acc.id);
                await refreshFacebookAccounts();
            };
            li.appendChild(deleteBtn);
            fbAccountList.appendChild(li);

            // Populate the selector
            const option = document.createElement('option');
            option.value = acc.id;
            option.textContent = acc.facebook_username;
            accountSelector.appendChild(option);
        });
    }

    // --- Action Handlers ---
    likeButton.addEventListener('click', () => handleAction('like'));
    commentButton.addEventListener('click', () => handleAction('comment'));
    shareButton.addEventListener('click', () => handleAction('share'));

    async function handleAction(type) {
        const url = postUrlInput.value;
        const accountId = accountSelector.value;
        const comment = commentContentInput.value;

        if (!url || !accountId) {
            status.textContent = 'URL and selected account are required.';
            return;
        }

        let actionPromise;
        let apiEndpoint;

        switch (type) {
            case 'like':
                actionPromise = window.electronAPI.likeFacebookPost(url, accountId);
                apiEndpoint = `${BACKEND_URL}/api/like-action`;
                break;
            case 'comment':
                if (!comment) {
                    status.textContent = 'Comment content is required.';
                    return;
                }
                actionPromise = window.electronAPI.autoCommentOnPost(url, comment, accountId);
                apiEndpoint = `${BACKEND_URL}/api/comment-action`;
                break;
            case 'share':
                actionPromise = window.electronAPI.autoSharePost(url, accountId);
                apiEndpoint = `${BACKEND_URL}/api/share-action`;
                break;
        }

        status.textContent = `Performing ${type} action...`;
        try {
            const playwrightResult = await actionPromise;
            if (!playwrightResult.success) throw new Error(playwrightResult.message);

            status.textContent = 'Action completed in browser, updating balance...';
            const backendResponse = await fetch(apiEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: currentUser.username })
            });
            const backendResult = await backendResponse.json();
            if (!backendResponse.ok) throw new Error(backendResult.error);

            currentUser.balance = backendResult.new_balance;
            thitBalance.textContent = currentUser.balance;
            status.textContent = 'Action successful!';
        } catch (error) {
            status.textContent = `Error: ${error.message}`;
        }
    }

    // --- UI Flow ---
    function showMainApp() {
        authSection.classList.add('hidden');
        mainAppSection.classList.remove('hidden');
        welcomeUser.textContent = currentUser.username;
        thitBalance.textContent = currentUser.balance;
    }
});
