import { TEXT_BASE_SIZE } from "../../../const";
import { useEmbed } from "../../../hooks";
import { useTranslation } from "../../../localization";
import type { CreditBundle, CustomCreditAmount } from "../../../types";
import {
  clampCustomCreditQuantity,
  customCreditAmountPrice,
  formatCurrency,
  formatNumber,
  getFeatureName,
} from "../../../utils";
import { cardBoxShadow } from "../../layout";
import { Box, Button, Flex, Icon, Input, Text } from "../../ui";

interface CreditsProps {
  isLoading: boolean;
  bundles: CreditBundle[];
  customCreditAmounts?: CustomCreditAmount[];
  isIndividualPurchase: boolean;
  updateCount: (id: string, count: number) => void;
  updateCustomCreditAmount?: (creditId: string, quantity: number) => void;
  toggle: (id: string) => void;
  currency?: string;
}

export const Credits = ({
  isLoading,
  bundles,
  customCreditAmounts = [],
  isIndividualPurchase,
  updateCount,
  updateCustomCreditAmount = () => {},
  toggle,
  currency,
}: CreditsProps) => {
  const { t, locale } = useTranslation();
  const { settings } = useEmbed();

  const cardPadding = settings.theme.card.padding / TEXT_BASE_SIZE;

  return (
    <Box
      $display="grid"
      $gridTemplateColumns="repeat(auto-fill, minmax(300px, 1fr))"
      $gap="1rem"
    >
      {bundles.map((bundle, index) => {
        const billingPrice = bundle.price;
        const price =
          typeof billingPrice?.priceDecimal === "string"
            ? Number(billingPrice.priceDecimal)
            : typeof billingPrice?.price === "number"
              ? billingPrice.price
              : undefined;
        const isSelected = bundle.count > 0;

        return (
          <Flex
            key={bundle.id}
            $position="relative"
            $flexDirection="column"
            $gap="2rem"
            $padding={`${cardPadding}rem`}
            $backgroundColor={settings.theme.card.background}
            $borderRadius={`${settings.theme.card.borderRadius / TEXT_BASE_SIZE}rem`}
            {...(isIndividualPurchase && {
              $outlineWidth: "2px",
              $outlineStyle: "solid",
              $outlineColor: isSelected
                ? settings.theme.primary
                : "transparent",
            })}
            {...(settings.theme.card.hasShadow && {
              $boxShadow: cardBoxShadow,
            })}
          >
            <Flex $flexDirection="column" $gap="0.75rem">
              <Box>
                <Box>
                  <Text display="heading3">{bundle.name}</Text>
                </Box>
                <Box>
                  <Text display="heading6">
                    {formatNumber(bundle.quantity ?? 0, { locale })}{" "}
                    {getFeatureName(bundle, locale)}
                  </Text>
                </Box>
              </Box>

              {typeof price === "number" && (
                <Box $marginBottom="0.5rem">
                  <Text>
                    {formatCurrency(price, {
                      locale,
                      currency: currency || bundle.price?.currency,
                    })}
                  </Text>
                </Box>
              )}
            </Flex>

            <Flex $flexDirection="column" $justifyContent="end" $flexGrow={1}>
              {isIndividualPurchase ? (
                <Button
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    toggle(bundle.id);
                  }}
                  $size="sm"
                  $color="primary"
                  $variant={isSelected ? "text" : "outline"}
                  $fullWidth
                >
                  {isSelected ? (
                    <>
                      <Icon name="check-rounded" size="sm" />
                      {t("Bundle selected")}
                    </>
                  ) : (
                    t("Choose bundle")
                  )}
                </Button>
              ) : (
                <Input
                  $size="lg"
                  type="number"
                  value={bundle.count}
                  min={0}
                  autoFocus={index === 0}
                  onFocus={(event) => {
                    event.target.select();
                  }}
                  onChange={(event) => {
                    event.preventDefault();

                    const value = parseInt(event.target.value);
                    if (!isNaN(value)) {
                      updateCount(bundle.id, value);
                    }
                  }}
                />
              )}
            </Flex>
          </Flex>
        );
      })}

      {customCreditAmounts.map((amount, index) => {
        const name = amount.creditPluralName || amount.creditName;
        const price = customCreditAmountPrice(amount, currency);

        return (
          <Flex
            key={amount.creditId}
            $position="relative"
            $flexDirection="column"
            $gap="2rem"
            $padding={`${cardPadding}rem`}
            $backgroundColor={settings.theme.card.background}
            $borderRadius={`${settings.theme.card.borderRadius / TEXT_BASE_SIZE}rem`}
            {...(settings.theme.card.hasShadow && {
              $boxShadow: cardBoxShadow,
            })}
          >
            <Flex $flexDirection="column" $gap="0.75rem">
              <Box>
                <Text display="heading3">{name}</Text>
              </Box>

              {price && (
                <Box $marginBottom="0.5rem">
                  <Text>
                    {t("$X per unit", {
                      cost: formatCurrency(price.amount, {
                        locale,
                        currency: price.currency,
                      }),
                      unit: amount.creditSingularName || amount.creditName,
                    })}
                  </Text>
                </Box>
              )}
            </Flex>

            <Flex
              $flexDirection="column"
              $justifyContent="end"
              $flexGrow={1}
              $gap="0.5rem"
            >
              {/* Uncontrolled: typing 500 with a minimum of 100 passes through
                  "5" and "50", which a controlled input would snap back. */}
              <Input
                $size="lg"
                type="number"
                aria-label={name}
                defaultValue={amount.quantity}
                min={0}
                max={amount.maxQuantity}
                autoFocus={bundles.length === 0 && index === 0}
                onFocus={(event) => {
                  event.target.select();
                }}
                onChange={(event) => {
                  const value = parseInt(event.target.value);
                  if (clampCustomCreditQuantity(amount, value) === value) {
                    updateCustomCreditAmount(amount.creditId, value);
                  }
                }}
                onBlur={(event) => {
                  const value = clampCustomCreditQuantity(
                    amount,
                    parseInt(event.target.value),
                  );
                  event.target.value = String(value);
                  if (value !== amount.quantity) {
                    updateCustomCreditAmount(amount.creditId, value);
                  }
                }}
              />

              <Flex $justifyContent="space-between" $gap="1rem">
                <Text style={{ opacity: 0.54 }}>
                  {t("Min–max quantity", {
                    min: formatNumber(amount.minQuantity, { locale }),
                    max: formatNumber(amount.maxQuantity, { locale }),
                  })}
                </Text>

                {amount.quantity > 0 && price && (
                  <Text>
                    {formatCurrency(amount.quantity * price.amount, {
                      locale,
                      currency: price.currency,
                    })}
                  </Text>
                )}
              </Flex>
            </Flex>
          </Flex>
        );
      })}
    </Box>
  );
};
