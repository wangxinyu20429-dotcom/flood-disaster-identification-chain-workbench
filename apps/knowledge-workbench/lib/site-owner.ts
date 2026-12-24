import {env} from "cloudflare:workers";
import type {ChatGPTUser} from "../app/chatgpt-auth";
export function isSiteOwner(user:ChatGPTUser|null){const expected=env.SITE_OWNER_EMAIL?.trim().toLowerCase();return Boolean(expected&&user?.email.trim().toLowerCase()===expected);}
