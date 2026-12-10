import { useLayoutEffect, useRef, useState } from "react";

import { useEmbed } from "../../../hooks";
import { useTranslation } from "../../../localization";
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  Flex,
  Text,
} from "../../ui";

interface PaymentFailureDialogProps {
  top?: number;
}

export const PaymentFailureDialog = ({ top }: PaymentFailureDialogProps) => {
  const { t } = useTranslation();

  const { paymentFailure, acknowledgePaymentFailure } = useEmbed();

  const dialogRef = useRef<HTMLDialogElement>(null);

  const [isModal, setIsModal] = useState(true);

  useLayoutEffect(() => {
    const element = dialogRef.current;
    if (!element) {
      return;
    }

    const isParentBody = element.parentElement === document.body;
    setIsModal(isParentBody);

    if (element.open) {
      return;
    }

    if (isParentBody) {
      element.showModal();
    } else {
      element.show();
    }
  }, []);

  if (!paymentFailure) {
    return null;
  }

  return (
    <Dialog
      ref={dialogRef}
      isModal={isModal}
      size="sm"
      top={top}
      onClose={acknowledgePaymentFailure}
      {...(!isModal && { open: true })}
    >
      <DialogHeader bordered onClose={acknowledgePaymentFailure}>
        <Text $size={18}>{t("Payment failed")}</Text>
      </DialogHeader>

      <DialogContent>
        <Flex
          $flexDirection="column"
          $flexGrow={1}
          $gap="1.5rem"
          $padding="1.5rem"
          $viewport={{
            md: {
              $padding: "2rem 3rem",
            },
          }}
        >
          <Text as="p">
            {t("Your plan has changed, but the payment failed", {
              message: paymentFailure.message,
            })}
          </Text>

          <Flex $flexWrap="wrap" $justifyContent="end" $gap="0.5rem">
            <Button
              type="button"
              onClick={acknowledgePaymentFailure}
              $size="sm"
              $color="secondary"
              $variant="ghost"
            >
              {t("Close")}
            </Button>

            {paymentFailure.invoiceUrl && (
              <Button
                as="a"
                href={paymentFailure.invoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                $size="sm"
                $color="primary"
              >
                {t("Pay invoice")}
              </Button>
            )}
          </Flex>
        </Flex>
      </DialogContent>
    </Dialog>
  );
};
