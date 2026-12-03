// --- 1. Workbox Logic ---
import { clientsClaim } from 'workbox-core'
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching'
import { registerRoute, NavigationRoute } from 'workbox-routing'
import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';

self.skipWaiting()
clientsClaim()

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

try {
    const handler = createHandlerBoundToURL('/')

    registerRoute(
        new NavigationRoute(handler)
    )
} catch (error) {
    console.warn('Error while registering cache route', { error })
}

const dictionary = {
    en: {
        title: 'Medication Time 💊',
        body: (q, name) => `Take ${q}x ${name}`,
        lowStockTitle: 'Low Stock Warning ⚠️',
        lowStockBody: (q, name, unit) => unit === 'ml'
            ? `You only have ${q} ml of ${name} left. Please restock soon!`
            : `You only have ${q} pills of ${name} left. Please restock soon!`,
        postpone1h: 'Postpone 1h ⏳',
        postponeLater: 'Postpone later 📅'
    },
    fr: {
        title: 'L\'heure de prendre vos médicaments 💊',
        body: (q, name) => `Prenez ${q}x ${name}`,
        lowStockTitle: 'Alerte Stock Bas ⚠️',
        lowStockBody: (q, name, unit) => unit === 'ml'
            ? `Il ne vous reste que ${q} ml de ${name}. Pensez à vous réapprovisionner !`
            : `Il ne vous reste que ${q} comprimés de ${name}. Pensez à vous réapprovisionner !`,
        postpone1h: 'Repousser d\'1h ⏳',
        postponeLater: 'Repousser plus tard 📅'
    }
};

// --- 4. Synchronous Firebase Initialization ---
// CRITICAL: Do NOT use fetch() here. The SW must init instantly to catch the push event.
const firebaseConfig = {
    'apiKey': 'AIzaSyD8L9ygNvkH0FO46dceDGmneRwQ7WuaFBk',
    'authDomain': 'my-pills-staging-460b5.firebaseapp.com',
    'projectId': 'my-pills-staging-460b5',
    'storageBucket': 'my-pills-staging-460b5.firebasestorage.app',
    'messagingSenderId': '824429090964',
    'appId': '1:824429090964:web:7e0cb8ae45c2424b8afc81',
    'measurementId': 'G-SBR5TS02DD'
};

const app = initializeApp(firebaseConfig);
const messaging = getMessaging(app);

onBackgroundMessage(messaging, (payload) => {
    const type = payload.data?.type;
    const browserLang = (navigator.language || 'en').split('-')[0];
    const lang = dictionary[browserLang] ? browserLang : 'en';

    if (type === 'reminder') {
        const medName = payload.data?.medName || 'Medication';
        const quantity = payload.data?.quantity || '1';

        return self.registration.showNotification(dictionary[lang].title, {
            body: dictionary[lang].body(quantity, medName),
            icon: '/icon_x192.png',
            data: payload.data,
            vibrate: [200, 100, 200],
            requireInteraction: true,
            silent: false
        });
    }

    if (type === 'low_stock') {
        const medName = payload.data?.medName || 'Medication';
        const quantity = payload.data?.quantity || '1';
        const unit = payload.data?.unit || 'pills';

        return self.registration.showNotification(dictionary[lang].lowStockTitle, {
            body: dictionary[lang].lowStockBody(quantity, medName, unit),
            icon: '/icon_x192.png',
            data: payload.data,
            vibrate: [200, 100, 200],
            requireInteraction: true,
            silent: false
        });
    }

    // Standard Firebase Console notifications carry payload.notification and are
    // displayed automatically by the Firebase Messaging SDK. Returning avoids duplicates.
    if (payload.notification) {
        return;
    }

    const title = payload.data?.title;
    const body = payload.data?.body;
    if (!title && !body) {
        return;
    }

    return self.registration.showNotification(title || '', {
        body: body || '',
        icon: '/icon_x192.png',
        data: { ...(payload.data || {}), type: type || 'broadcast' }
    });
});

self.addEventListener('notificationclick', (event) => {
    // 1. Close the notification immediately
    event.notification.close();

    const data = event.notification?.data?.FCM_MSG?.data || event.notification?.data || {};
    const action = event.action;

    console.log('Notification clicked. Action:', action);

    // 2. Determine the target URL
    const urlBase = self.registration.scope.replace(/\/$/, '');
    let targetUrl = `${urlBase}/medications`;

    if (data.type === 'reminder') {
        targetUrl = data.reminderId
            ? `${urlBase}/reminders?action=confirm&reminderId=${data.reminderId}&t=${Date.now()}`
            : `${urlBase}/reminders`;
    }

    // 3. The "Focus or Open" Pattern
    const promiseChain = clients.matchAll({
        type: 'window',
        includeUncontrolled: true
    }).then((windowClients) => {
        // A. If there is already a window open, focus it and navigate
        for (let i = 0; i < windowClients.length; i++) {
            const client = windowClients[i];
            // Check if the client is valid and focusable
            if (client.url.startsWith(urlBase) && 'focus' in client) {
                return client.focus().then((focusedClient) => {
                    // CRITICAL: Explicitly navigate the focused client to the new URL
                    if ('navigate' in focusedClient) {
                        return focusedClient.navigate(targetUrl);
                    }
                });
            }
        }

        // B. If no window is open, open a new one
        if (clients.openWindow) {
            return clients.openWindow(targetUrl);
        }
    });
    event.waitUntil(promiseChain);
});