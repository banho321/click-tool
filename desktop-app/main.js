const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { chromium } = require('playwright');
const fetch = require('node-fetch'); // Using node-fetch for backend calls in main process

const BACKEND_URL = 'http://localhost:3000';

function createWindow() {
    const mainWindow = new BrowserWindow({
        width: 800,
        height: 800, // Increased height for new UI
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        }
    });
    mainWindow.loadFile('index.html');
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

// --- Helper function to perform actions with a specific account context ---
const performActionWithAccount = async (accountId, actionCallback) => {
    let browser;
    try {
        // Step 1: Fetch cookies for the selected account
        const response = await fetch(`${BACKEND_URL}/api/facebook/cookies/${accountId}`);
        if (!response.ok) throw new Error('Could not fetch account cookies.');
        const cookies = await response.json();

        // Step 2: Launch browser and create a context with the saved cookies
        browser = await chromium.launch({ headless: false });
        const context = await browser.newContext();
        await context.addCookies(cookies);

        // Step 3: Execute the specific action (like, comment, share)
        await actionCallback(context);

        await browser.close();
        return { success: true, message: 'Action completed successfully!' };
    } catch (error) {
        if (browser) await browser.close();
        console.error('Playwright Error:', error);
        return { success: false, message: error.message };
    }
};

// --- Modified Action Handlers ---
ipcMain.handle('like-post', (event, url, accountId) =>
    performActionWithAccount(accountId, async (context) => {
        const page = await context.newPage();
        await page.goto(url);
        const selector = 'div[aria-label="Like"][role="button"]';
        await page.waitForSelector(selector, { timeout: 15000 });
        await page.click(selector);
    })
);

ipcMain.handle('auto-comment', (event, url, comment, accountId) =>
    performActionWithAccount(accountId, async (context) => {
        const page = await context.newPage();
        await page.goto(url);
        const selector = 'div[aria-label="Write a comment"]';
        await page.waitForSelector(selector, { timeout: 15000 });
        await page.click(selector);
        await page.keyboard.type(comment);
        await page.keyboard.press('Enter');
        await page.waitForTimeout(3000);
    })
);

ipcMain.handle('auto-share', (event, url, accountId) =>
    performActionWithAccount(accountId, async (context) => {
        const page = await context.newPage();
        await page.goto(url);
        const shareSelector = 'div[aria-label="Send this to friends or post it on your timeline."]';
        await page.waitForSelector(shareSelector, { timeout: 15000 });
        await page.click(shareSelector);
        const shareNowSelector = 'div[aria-label="Share Now (Public)"]';
        await page.waitForSelector(shareNowSelector, { timeout: 10000 });
        await page.click(shareNowSelector);
        await page.waitForTimeout(3000);
    })
);


// --- Account Management Handlers ---
ipcMain.handle('add-facebook-account', async () => {
    const browser = await chromium.launch({ headless: false });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('https://www.facebook.com');

    const result = await new Promise((resolve) => {
        const win = BrowserWindow.getFocusedWindow();
        dialog.showMessageBox(win, {
            type: 'info',
            title: 'Add Facebook Account',
            message: 'Please log in to your Facebook account in the new window. Once you are successfully logged in, click "OK" to save the session.',
            buttons: ['OK', 'Cancel']
        }).then(async ({ response }) => {
            if (response === 0) { // OK button
                try {
                    const cookies = await context.cookies();
                    const username = await page.evaluate(() => {
                        // This is a bit fragile, might need a better way
                        const profileLink = document.querySelector('a[href*="profile.php"]');
                        return profileLink ? profileLink.textContent : 'Unknown';
                    });
                    resolve({ success: true, cookies, username });
                } catch (error) {
                    resolve({ success: false, message: error.message });
                }
            } else { // Cancel button
                resolve({ success: false, message: 'User cancelled.' });
            }
            await browser.close();
        });
    });
    return result;
});

ipcMain.handle('get-facebook-accounts', async (event, userId) => {
    try {
        const response = await fetch(`${BACKEND_URL}/api/facebook/list/${userId}`);
        if (!response.ok) throw new Error('Failed to fetch accounts.');
        return await response.json();
    } catch (error) {
        return [];
    }
});

ipcMain.handle('delete-facebook-account', async (event, accountId) => {
    try {
        const response = await fetch(`${BACKEND_URL}/api/facebook/delete/${accountId}`, { method: 'DELETE' });
        if (!response.ok) throw new Error('Failed to delete account.');
        return { success: true };
    } catch (error) {
        return { success: false, message: error.message };
    }
});
