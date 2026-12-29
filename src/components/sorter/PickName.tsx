import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Text } from '../ui/text';
import { styled } from 'styled-system/jsx';

/**
 * The name on a card. While the card can be picked it is a button, and its click reaches the card.
 * The card itself cannot be one: song cards contain a video or a player.
 */
export function PickName({ name, canPick }: { name: ReactNode; canPick: boolean }) {
  const { t } = useTranslation();
  const text = (
    <Text
      as={canPick ? 'span' : undefined}
      layerStyle="textStroke"
      color="var(--color)"
      fontSize="2xl"
      fontWeight="bold"
    >
      {name}
    </Text>
  );
  if (!canPick) return text;

  return (
    <styled.button
      type="button"
      aria-label={t('sort.pick', { name })}
      cursor="pointer"
      rounded="l1"
      px="2"
      _focusVisible={{ outline: '3px solid', outlineColor: 'fg.default', outlineOffset: '2px' }}
    >
      {text}
    </styled.button>
  );
}

/** Says the next two for those who cannot see the cards change. */
export function NextPair({ left, right }: { left?: string; right?: string }) {
  const { t } = useTranslation();

  return (
    <styled.span role="status" srOnly>
      {left && right ? t('sort.next_pair', { left, right }) : ''}
    </styled.span>
  );
}
