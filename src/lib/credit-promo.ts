import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
export const redeemCreditPromo = createServerFn({ method: "POST" })
  .validator(
    z.object({
      code: z
        .string()
        .trim()
        .min(8)
        .max(128)
        .regex(/^[A-Za-z0-9-]+$/),
    }),
  )
  .handler(async ({ data }) => {
    const { redeemCreditPromoForCurrentUser } =
      await import("#/lib/credit-promo.server");
    return redeemCreditPromoForCurrentUser(data.code);
  });
