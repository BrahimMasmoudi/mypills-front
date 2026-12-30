import { useUserStore } from '~/store/userStore'

export default defineNuxtRouteMiddleware(() => {
    const userStore = useUserStore()
    if (!userStore.isSuperUser) {
        return navigateTo('/')
    }
})
