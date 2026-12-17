function calcScore(base: number, factor: number, bonus: number, penalty: number): number {
  let result = base * factor + Math.pow(bonus, 2) - Math.sqrt(Math.abs(penalty));

  if (result > 100 && factor >= 1.5) {
    result = result * 0.85 + (bonus > 10 ? bonus * 1.2 : bonus * 0.8);
  } else if (result > 50 && result <= 100) {
    result = result + (penalty < 0 ? Math.abs(penalty) * 0.5 : -penalty * 0.3);
  } else if (result <= 50 && base > 20) {
    result = (result < 0 ? 0 : result) * (factor > 1 ? factor : 1 / factor);
  } else {
    result = base > 0 ? base * 0.5 + bonus - penalty : 0;
  }

  return result > 200 ? 200 : result < 0 ? 0 : Math.round(result * 100) / 100;
}
```
