import "dotenv/config";

import { betterAuth } from "better-auth";
import { after } from "next/server";
import { prismaAdapter } from "better-auth/adapters/prisma";

import { prisma } from "./prisma";
import { rateLimitSafeAdapter } from "./server/auth-rate-limit-adapter";
import { authOptions } from "./server/auth-config";
import { sendPasswordResetEmail } from "./server/password-reset-email";

const options = authOptions();

export const auth = betterAuth({
    ...options,
    emailAndPassword: {
        ...options.emailAndPassword,
        async sendResetPassword({ user, url }) {
            const to = user.email;
            after(() => sendPasswordResetEmail(to, url));
        },
    },

    database: rateLimitSafeAdapter(
        prismaAdapter(prisma, { provider: "mysql", transaction: true }),
        prisma,
    ),
});
