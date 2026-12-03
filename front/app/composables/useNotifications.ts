import { getToken, onMessage, type MessagePayload } from 'firebase/messaging'
import { httpsCallable } from 'firebase/functions'
import { useQueueToast } from '~/composables/useQueueToast'

export const useNotifications = () => {
    const { $functions, $config, $messaging, $i18n } = useNuxtApp()
    const { addToast, removeToast } = useQueueToast()

    const registerNotificationToken = async () => {
        try {
            const permission = await Notification.requestPermission()
            if (permission !== 'granted') return

            const registration = await navigator.serviceWorker.ready
            const currentToken = await getToken($messaging, {
                vapidKey: $config.public.firebase.cloudMessaging.vapidKey,
                serviceWorkerRegistration: registration,
            })
            if (currentToken) {
                const saveToken = httpsCallable($functions, 'saveUserToken')
                await saveToken({ fcmToken: currentToken })
            }
        } catch (error) {
            console.error('Error saving notification token:', error)
        }
    }

    const handleForegroundMessage = (payload: MessagePayload) => {
        const data = payload.data || {}
        const type = data.type

        if (type === 'reminder') {
            const { medName, quantity, reminderId } = data
            const title = $i18n.t('notification.title')
            const body = $i18n.t('notification.body', { quantity, medName })

            let toastId: number | undefined

            const navigateAndDismiss = (path: string) => {
                if (!reminderId) return
                navigateTo(path)
                if (toastId !== undefined) {
                    removeToast(toastId)
                }
            }

            const actions: { label: string, onClick: () => void }[] = [
                {
                    label: $i18n.t('reminderConfirmation.taken'),
                    onClick: () => navigateAndDismiss(`/reminders?action=confirm&reminderId=${reminderId}`),
                },
                {
                    label: $i18n.t('reminderConfirmation.postpone1h'),
                    onClick: () => navigateAndDismiss(`/reminders?action=postpone-1h&reminderId=${reminderId}`),
                },
                {
                    label: $i18n.t('reminderConfirmation.postponeLater'),
                    onClick: () => navigateAndDismiss(`/reminders?action=postpone-later&reminderId=${reminderId}`),
                },
            ]

            toastId = addToast('success', `${title} ${body}`, actions)
            return
        }

        if (type === 'low_stock') {
            const warningKey = data.unit === 'ml' ? 'meds.lowStockWarningMl' : 'meds.lowStockWarning'
            const message = $i18n.t(warningKey, {
                count: data.quantity || '1',
                name: data.medName || '',
            })

            let toastId: number | undefined
            toastId = addToast('warning', message, [
                {
                    label: $i18n.t('notification.view'),
                    onClick: () => {
                        navigateTo('/medications')
                        if (toastId !== undefined) {
                            removeToast(toastId)
                        }
                    },
                },
            ])
            return
        }

        const title = payload.notification?.title ?? data.title
        const body = payload.notification?.body ?? data.body
        const message = [title, body].filter(Boolean).join(' — ')

        if (message) {
            addToast('info', message)
        }
    }

    const listenForMessages = () => {
        onMessage($messaging, handleForegroundMessage)
    }

    return { registerNotificationToken, listenForMessages }
}
