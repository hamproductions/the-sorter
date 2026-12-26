import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Grid, HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { RadioButtonGroup } from '~/components/ui/radio-button-group';
import { RadioGroup } from '~/components/ui/radio-group';
import { Text } from '~/components/ui/styled/text';
import { calculateMaxComparisons } from '~/utils/sort';
import { TOP_SORT_LIMITS, calculateMaxTopComparisons } from '~/utils/top-sort';

const TOP_SORT_EXTEND_COUNT = 10;
const FULL_SORT = 'all';
const TOP_SORT = 'top';

const GoalCard = ({
  value,
  title,
  picks,
  isSelected,
  children
}: {
  value: string;
  title: string;
  picks: string;
  isSelected: boolean;
  children?: React.ReactNode;
}) => (
  <Stack
    data-selected={isSelected || undefined}
    gap="2"
    borderColor="border.default"
    borderRadius="l2"
    borderWidth="1px"
    py="3"
    px="3.5"
    transition="border-color 0.15s, background 0.15s"
    _selected={{ borderColor: 'fg.muted', bg: 'bg.subtle' }}
  >
    <RadioGroup.Item value={value} cursor="pointer" alignItems="flex-start">
      <RadioGroup.ItemControl mt="0.5" />
      <RadioGroup.ItemText>
        <Stack gap="0.5">
          <Text fontWeight="semibold">{title}</Text>
          <Text color="fg.muted" fontSize="xs">
            {picks}
          </Text>
        </Stack>
      </RadioGroup.ItemText>
      <RadioGroup.ItemHiddenInput />
    </RadioGroup.Item>
    {children}
  </Stack>
);

export const TopLimitSelect = ({
  value,
  onChange,
  itemCount
}: {
  value: number;
  onChange: (value: number) => void;
  itemCount: number;
}) => {
  const { t } = useTranslation();
  const [lastTopLimit, setLastTopLimit] = useState(value > 0 ? value : TOP_SORT_LIMITS[0]);
  const topLimit = value > 0 ? value : lastTopLimit;
  const isTop = value > 0;

  const selectTop = (limit: number) => {
    setLastTopLimit(limit);
    onChange(limit);
  };

  return (
    <RadioGroup.Root
      value={isTop ? TOP_SORT : FULL_SORT}
      onValueChange={(e) => (e.value === TOP_SORT ? selectTop(topLimit) : onChange(0))}
      size="sm"
      colorPalette="gray"
      w="full"
      maxW="lg"
    >
      <Grid gap="2" gridTemplateColumns={{ base: '1fr', sm: '1fr 1fr' }} w="full">
        <GoalCard
          value={FULL_SORT}
          title={t('settings.full_sort')}
          picks={t('settings.max_comparisons', { count: calculateMaxComparisons(itemCount) })}
          isSelected={!isTop}
        />
        <GoalCard
          value={TOP_SORT}
          title={t('settings.top_sort')}
          picks={t('settings.max_comparisons', {
            count: calculateMaxTopComparisons(itemCount, topLimit)
          })}
          isSelected={isTop}
        >
          <Box
            data-selected={isTop || undefined}
            pl="7"
            opacity="0.5"
            transition="opacity 0.15s"
            _selected={{ opacity: 1 }}
          >
            <RadioButtonGroup.Root
              value={isTop ? String(topLimit) : null}
              onValueChange={(e) => e.value !== null && selectTop(Number(e.value))}
              size="sm"
              variant="outline"
              aria-label={t('settings.top_sort')}
              colorPalette="gray"
              gap="1"
            >
              {TOP_SORT_LIMITS.map((limit) => (
                <RadioButtonGroup.Item
                  key={limit}
                  value={String(limit)}
                  onClick={() => selectTop(limit)}
                  minW="10"
                  h="7"
                  px="2.5"
                  _checked={{
                    borderColor: 'fg.muted',
                    bg: 'bg.emphasized',
                    boxShadow: 'none',
                    color: 'fg.default'
                  }}
                >
                  <RadioButtonGroup.ItemText fontSize="xs">{limit}</RadioButtonGroup.ItemText>
                  <RadioButtonGroup.ItemHiddenInput />
                </RadioButtonGroup.Item>
              ))}
            </RadioButtonGroup.Root>
          </Box>
        </GoalCard>
      </Grid>
    </RadioGroup.Root>
  );
};

export const TopSortSummary = ({
  limit,
  unrankedCount,
  onExtend
}: {
  limit: number;
  unrankedCount: number;
  onExtend: (count: number) => void;
}) => {
  const { t } = useTranslation();

  return (
    <HStack gap="2" justifyContent="center" flexWrap="wrap">
      <Text fontSize="sm">{t('sort.top_summary', { count: limit, unranked: unrankedCount })}</Text>
      {unrankedCount > 0 && (
        <Button size="sm" variant="outline" onClick={() => onExtend(TOP_SORT_EXTEND_COUNT)}>
          {t('sort.rank_more', { count: Math.min(TOP_SORT_EXTEND_COUNT, unrankedCount) })}
        </Button>
      )}
    </HStack>
  );
};
