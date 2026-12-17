function calcScore(base: number, factor: number, bonus: number, penalty: number): number {
  let result = base * factor + Math.pow(bonus, 2) - Math.sqrt(Math.abs(penalty));

  switch (true) {
    case result > 100 && factor >= 1.5: {
      let bonusPart;
      if (bonus > 10) {
        bonusPart = bonus * 1.2;
      } else {
        bonusPart = bonus * 0.8;
      }
      result = result * 0.85 + bonusPart;
      break;
    }
    case result > 50 && result <= 100: {
      if (penalty < 0) {
        result = result + Math.abs(penalty) * 0.5;
      } else {
        result = result - penalty * 0.3;
      }
      break;
    }
    case result <= 50 && base > 20: {
      let safeResult;
      if (result < 0) {
        safeResult = 0;
      } else {
        safeResult = result;
      }

      let multiplier;
      if (factor > 1) {
        multiplier = factor;
      } else {
        multiplier = 1 / factor;
      }

      result = safeResult * multiplier;
      break;
    }
    default: {
      if (base > 0) {
        result = base * 0.5 + bonus - penalty;
      } else {
        result = 0;
      }
      break;
    }
  }

  if (result > 200) {
    return 200;
  } else if (result < 0) {
    return 0;
  } else {
    return Math.round(result * 100) / 100;
  }
}
```
