export const Fill = styled.div<{ $score: number; $status?: string; $applied?: boolean }>`
	position: absolute;
	inset: 0 auto 0 0;
	width: ${({ $score }) => `${Math.round($score * 100)}%`};
	background: ${({ $status, theme }) =>
		($status ? theme.colors.status?.[$status] : undefined)?.content ?? theme.colors.section};
	opacity: ${({ $applied }) => ($applied ? 1 : 0.25)};
`;
