import { defineStore } from 'pinia'
import { GoogleAuthProvider, signInWithPopup, signOut, type User, type UserCredential } from '@firebase/auth'
import { useFirebaseAuth, useDocument } from 'vuefire'
import { doc } from 'firebase/firestore'
import { shallowRef, markRaw, computed } from 'vue'
import type { UserProfile } from '~/types/user'
import { httpsCallable } from 'firebase/functions'

export const useUserStore = defineStore('userStore', () => {
    const firestore = useFirestore()
    const auth = useFirebaseAuth()
    const userCredentials = shallowRef<UserCredential>()
    const user = shallowRef<User>()

    // Profile source and data
    const userDocSource = computed(() => user.value ? doc(firestore, 'users', user.value.uid) : null)
    const { data: profile } = useDocument<UserProfile>(userDocSource)

    const isSuperUser = computed(() => profile.value?.role === 'super_user')

    const saveUserProfile = async (u: User) => {
        const { $functions } = useNuxtApp()
        const save = httpsCallable($functions, 'saveUser')
        await save({
            name: u.displayName,
            email: u.email
        })
    }

    const login = async () => {
        const cred = await signInWithPopup(auth!, new GoogleAuthProvider())
        userCredentials.value = markRaw(cred)
        user.value = markRaw(cred.user)
    }

    const logOut = async () => {
        await signOut(auth!)
        user.value = undefined
    }

    return {
        login,
        logOut,
        userCredentials,
        user,
        profile,
        isSuperUser,
        saveUserProfile,
    }
}, { persist: { pick: ['user'] } })
