import { endpoints } from "./endpoints";
import { request } from "./rest-client";
import type { DestroyIdentityPayload, IdentityPayload } from "./types";

export async function createIdentity(
  deviceSecret: string,
): Promise<IdentityPayload> {
  return request<IdentityPayload>(endpoints.identity(), {
    method: "POST",
    body: { deviceSecret },
  });
}

export async function updateIdentityName(
  displayName: string,
): Promise<IdentityPayload> {
  return request<IdentityPayload>(endpoints.identityName(), {
    method: "POST",
    body: { displayName },
  });
}

export async function renewIdentity(): Promise<IdentityPayload> {
  return request<IdentityPayload>(endpoints.identityRenew(), {
    method: "POST",
  });
}

export async function destroyIdentity(): Promise<DestroyIdentityPayload> {
  return request<DestroyIdentityPayload>(endpoints.identity(), {
    method: "DELETE",
  });
}
