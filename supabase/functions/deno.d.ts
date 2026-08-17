// Type definitions for Supabase Edge Functions in Deno environment

declare namespace Deno {
  export interface Env {
    get(key: string): string | undefined;
    set(key: string, value: string): void;
    has(key: string): boolean;
    delete(key: string): void;
    toObject(): Record<string, string>;
  }

  export const env: Env;

  export interface ServeOptions {
    port?: number;
    hostname?: string;
    signal?: AbortSignal;
    onError?: (error: unknown) => Response | Promise<Response>;
    onListen?: (params: { hostname: string; port: number }) => void;
  }

  export function serve(
    handler: (req: Request) => Response | Promise<Response>
  ): void;

  export function serve(
    options: ServeOptions,
    handler: (req: Request) => Response | Promise<Response>
  ): void;
}

declare module "npm:@supabase/supabase-js@2" {
  export * from "@supabase/supabase-js";
}

declare module "npm:zod@3" {
  export * from "zod";
}

declare module "npm:@turf/turf@7" {
  export * from "@turf/turf";
}
