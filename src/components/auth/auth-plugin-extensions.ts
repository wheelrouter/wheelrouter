"use client"

import type { ComponentType, ReactNode } from "react"

import type { SocialLayout } from "./provider-buttons"

export type AuthViewComponentProps = {
  className?: string
  socialLayout?: SocialLayout
  socialPosition?: "top" | "bottom"
}

export type AuthButtonProps = {
  view: string
}

export type AuthPluginExtension = {
  id: string
  authButtons?: Array<ComponentType<AuthButtonProps>>
  captchaComponent?: ReactNode
  fallbackViews?: {
    auth?: {
      signIn?: ComponentType<AuthViewComponentProps>
    }
  }
  viewPaths?: {
    auth?: Record<string, string>
  }
  views?: {
    auth?: Record<string, ComponentType<AuthViewComponentProps>>
  }
}

export function getAuthPluginExtensions(
  plugins: readonly unknown[],
): Array<AuthPluginExtension> {
  return plugins as Array<AuthPluginExtension>
}
