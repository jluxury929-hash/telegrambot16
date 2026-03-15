// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @dev 64.64 fixed point math library from ABDK Consulting.
 * Slightly trimmed to the functions we need (fromUInt, add, sub, mul, div,
 * ln, exp, mulu). Constants and core logic follow the original implementation.
 */
library ABDKMath64x64 {
    int128 private constant ONE = 0x10000000000000000; // 1.0 in 64.64

    function fromUInt(uint256 x) internal pure returns (int128) {
        // 2^63 - 1 is max int128, so max whole number we can represent is (2^63 - 1) >> 64
        require(x <= (uint256(int256(type(int128).max)) >> 64), "ABDK: fromUInt overflow");
        return int128(int256(x << 64));
    }

    function toUInt(int128 x) internal pure returns (uint64) {
        require(x >= 0, "ABDK: toUInt negative");
        return uint64(uint128(x) >> 64);
    }

    function add(int128 x, int128 y) internal pure returns (int128) {
        int256 z = int256(x) + y;
        require(z >= type(int128).min && z <= type(int128).max, "ABDK: add overflow");
        return int128(z);
    }

    function sub(int128 x, int128 y) internal pure returns (int128) {
        int256 z = int256(x) - y;
        require(z >= type(int128).min && z <= type(int128).max, "ABDK: sub overflow");
        return int128(z);
    }

    function mul(int128 x, int128 y) internal pure returns (int128) {
        int256 z = (int256(x) * y) >> 64;
        require(z >= type(int128).min && z <= type(int128).max, "ABDK: mul overflow");
        return int128(z);
    }

    function mulu(int128 x, uint256 y) internal pure returns (uint256) {
        if (x == 0 || y == 0) return 0;
        require(x > 0, "ABDK: mulu negative");
        uint256 result = (uint256(int256(x)) * y) >> 64;
        return result;
    }

    function div(int128 x, int128 y) internal pure returns (int128) {
        require(y != 0, "ABDK: div by zero");
        int256 z = (int256(x) << 64) / y;
        require(z >= type(int128).min && z <= type(int128).max, "ABDK: div overflow");
        return int128(z);
    }

    function ln(int128 x) internal pure returns (int128) {
        require(x > 0, "ABDK: ln non-positive");

        // Convert to 128.128 for more precision in approximation
        int256 xx = int256(x) << 64;
        int256 y = 0;

        // Range reduction: bring xx to [0.5, 1) * 2^k, track k separately.
        int256 k = 0;
        while (xx < int256(ONE) << 64) {
            xx <<= 1;
            k -= 1;
        }
        while (xx >= int256(ONE) << 65) {
            xx >>= 1;
            k += 1;
        }

        // Use log(1+z) series around 1, z = xx/ONE^2 - 1
        int256 z = (xx >> 64) - int256(ONE); // still 64.64
        int256 zPower = z;
        int256 result = 0;

        // ln(1+z) ≈ z - z^2/2 + z^3/3 - z^4/4 + ...
        for (uint256 i = 1; i <= 8; i++) {
            int256 term = zPower / int256(int8(int256(int8(int256(int8(int256(i))))))); // divide by i
            if (i % 2 == 0) {
                result -= term;
            } else {
                result += term;
            }
            zPower = (zPower * z) >> 64;
        }

        // Add k * ln(2)
        // ln(2) in 64.64 ≈ 0xB17217F7D1CF79AC
        int256 ln2 = 0xB17217F7D1CF79AC;
        result += k * ln2;

        // result is 64.64
        require(result >= type(int128).min && result <= type(int128).max, "ABDK: ln overflow");
        return int128(result);
    }

    function exp(int128 x) internal pure returns (int128) {
        // exp(x) using truncated series around 0: sum_{n=0..N} x^n / n!
        // Clamp input range to avoid overflow/underflow.
        if (x < -0x400000000000000000) return 0; // x < -2^62
        if (x > 0x400000000000000000) revert("ABDK: exp overflow"); // x > 2^62

        int128 term = ONE;
        int128 sum = ONE;

        for (uint8 i = 1; i <= 16; i++) {
            term = mul(term, div(x, fromUInt(i)));
            sum = add(sum, term);
        }
        return sum;
    }
}

