import { z } from 'zod'
export const avatars = ['ball', 'bat', 'cup', 'cap', 'star', 'bolt'] as const
export const displayName = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .refine((x) => !/[\p{Cc}\p{Cf}<>]/u.test(x))
export const profileInput = z.object({ name: displayName, avatar: z.enum(avatars) }).strict()
const email = z.string().trim().toLowerCase().max(254).email()
export const loginInput = z.object({ email, password: z.string().min(1).max(128) })
export const signupInput = loginInput.extend({
  name: displayName,
  password: z
    .string()
    .min(8)
    .max(128)
    .refine((p) => p.trim().length > 0),
})
export const account = z.object({
  ...profileInput.shape,
  id: z.string().uuid(),
  email,
  role: z.enum(['fan', 'admin']),
})
export const authResponse = z.object({ user: account, token: z.string().min(1) })
export type Account = z.infer<typeof account>
export type AuthResponse = z.infer<typeof authResponse>
