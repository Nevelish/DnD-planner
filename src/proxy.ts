import NextAuth from "next-auth";

import { authConfig } from "@/lib/auth.config";

export const { auth: proxy } = NextAuth(authConfig);

export default proxy;

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|icons/|site.webmanifest|sw\\.js$|.*\\.(?:ico|svg|png|jpg|jpeg|gif|webp|webmanifest)$).*)",
  ],
};
