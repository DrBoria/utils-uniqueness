export const Fill = styled.div<{ $score: number; $color?: string; $applied?: boolean }>`
	position: absolute;
	inset: 0 auto 0 0;
	width: ${(p) => `${Math.round(p.$score * 100)}%`};
	background: ${(p) => p.$color};
	opacity: ${(p) => (p.$applied ? 1 : 0.25)};
`;

