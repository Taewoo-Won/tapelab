#!/bin/sh
# On a fork with circuits from test/fork.mjs (ref=$1, good=$2, buggy=$3): deploy TapeLabGrader, create a lab, check and submit.
set -e; F=${FOUNDRY:-$HOME/.cache/factory/foundry/bin}; R=${RPC:-http://127.0.0.1:8547}; A=0x7e57000000000000000000000000000000000c09; P=0x9e2849c04a513fe64db07521cbe52d078d905c0e
cd "$(dirname "$0")/../contracts"
G=$($F/forge create src/TapeLabGrader.sol:TapeLabGrader --rpc-url $R --unlocked --from $A --broadcast --constructor-args $P | grep -o 'Deployed to: 0x[0-9a-fA-F]*' | awk '{print $3}')
$F/cast send $G "createLab(uint256,uint32,string)" $1 16 "Lab 3 full adder" --rpc-url $R --unlocked --from $A >/dev/null
for c in $1 $2 $3; do echo "check #$c: $($F/cast call $G 'check(uint256,uint256)(bool,uint256,uint256)' 0 $c --rpc-url $R | tr '\n' ' ')"; done
$F/cast send $G "submit(uint256,uint256)" 0 $2 --rpc-url $R --unlocked --from $A >/dev/null
$F/cast send $G "submit(uint256,uint256)" 0 $1 --rpc-url $R --unlocked --from $A 2>&1 | grep -q "copy of reference" && echo "OK: copy of reference refused"
test "$($F/cast call $G 'passed(uint256,address)(uint256)' 0 $A --rpc-url $R)" = "$2" && echo "OK: grader $G recorded pass #$2"
$F/cast send $G "createLab(uint256,uint32,string)" 6 0 "latch ref" --rpc-url $R --unlocked --from $A 2>&1 | grep -q "sequential reference not supported" && echo "OK: sequential reference (mainnet #6, 8 latches) refused"
# Reference truth table stored once at createLab (lab 0 = full adder: 8 rows x outLen bytes)
T=$($F/cast call $G 'labTable(uint256)(uint16,bytes)' 0 --rpc-url $R | tr '\n' ' '); echo "lab 0 table: $T"
