// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./ABDKMath64x64.sol";

/**
 * @title LMSRMath
 * @notice LMSR (Logarithmic Market Scoring Rule) math for binary markets.
 *
 * Quantities qYes, qNo, b, and collateralIn are expressed in the same units
 * as the collateral token (e.g., 6‑decimals for USDC). Internally, the
 * calculations are done in 64.64 fixed point via ABDKMath64x64.
 *
 * Cost function:
 *   C(q) = b * ln( exp(qYes / b) + exp(qNo / b) )
 *
 * Instantaneous YES price:
 *   pYes = 1 / (1 + exp((qNo - qYes) / b))
 *
 * For a given collateralIn, we binary‑search deltaQ such that:
 *   C(q + deltaQ) - C(q) ~= collateralIn
 */
library LMSRMath {
    using ABDKMath64x64 for int128;

    uint256 internal constant ONE_E18 = 1e18;

    function _to64x64(uint256 x) private pure returns (int128) {
        return ABDKMath64x64.fromUInt(x);
    }

    function _cost(int128 qYes64, int128 qNo64, int128 b64) private pure returns (int128) {
        // a = qYes / b, c = qNo / b
        int128 a = qYes64.div(b64);
        int128 c = qNo64.div(b64);

        int128 m = a >= c ? a : c;
        // exp(a - m), exp(c - m)
        int128 expA = ABDKMath64x64.exp(a.sub(m));
        int128 expC = ABDKMath64x64.exp(c.sub(m));
        int128 sumExp = expA.add(expC);

        int128 lnSumExp = ABDKMath64x64.ln(sumExp);
        int128 res = b64.mul(m.add(lnSumExp));
        return res;
    }

    /**
     * @notice Compute outcome exposure (deltaQ) to mint for a given collateral amount.
     * @param qYes Current cumulative YES exposure (collateral units).
     * @param qNo Current cumulative NO exposure (collateral units).
     * @param b Liquidity parameter (collateral units, controls max loss).
     * @param collateralIn Amount of collateral the trader spends.
     * @param sideYes True if buying YES, false if buying NO.
     * @return deltaQ Amount of outcome tokens to mint (same units as collateral).
     */
    function computeDeltaQForCollateral(
        uint256 qYes,
        uint256 qNo,
        uint256 b,
        uint256 collateralIn,
        bool sideYes
    ) internal pure returns (uint256 deltaQ) {
        if (collateralIn == 0 || b == 0) return 0;

        int128 qYes64 = _to64x64(qYes);
        int128 qNo64 = _to64x64(qNo);
        int128 b64 = _to64x64(b);
        int128 collIn64 = _to64x64(collateralIn);

        int128 cost0 = _cost(qYes64, qNo64, b64);

        // Simple upper bound for search: assume price won't exceed 1,
        // so deltaQ won't exceed collateralIn.
        int128 lo = 0;
        int128 hi = collIn64;

        for (uint8 i = 0; i < 64; i++) {
            int128 mid = (lo + hi) >> 1;
            int128 qYesNew = qYes64;
            int128 qNoNew = qNo64;
            if (sideYes) {
                qYesNew = qYesNew.add(mid);
            } else {
                qNoNew = qNoNew.add(mid);
            }

            int128 cost1 = _cost(qYesNew, qNoNew, b64);
            int128 diff = cost1.sub(cost0);

            if (diff > collIn64) {
                hi = mid;
            } else {
                lo = mid;
            }
        }

        deltaQ = ABDKMath64x64.toUInt(lo);
    }

    /**
     * @notice Compute instantaneous price of YES, scaled by 1e18.
     */
    function priceYes(
        uint256 qYes,
        uint256 qNo,
        uint256 b
    ) internal pure returns (uint256 priceE18) {
        if (b == 0) {
            // avoid division by zero; default to 50/50
            return ONE_E18 / 2;
        }

        int128 qYes64 = _to64x64(qYes);
        int128 qNo64 = _to64x64(qNo);
        int128 b64 = _to64x64(b);

        int128 diffOverB = qNo64.sub(qYes64).div(b64);
        int128 eDelta = ABDKMath64x64.exp(diffOverB);

        // pYes = 1 / (1 + e^{(qNo - qYes)/b})
        int128 denom = eDelta.add(ABDKMath64x64.fromUInt(1));
        int128 pYes64 = ABDKMath64x64.div(ABDKMath64x64.fromUInt(1), denom);

        priceE18 = ABDKMath64x64.mulu(pYes64, ONE_E18);
    }
}


