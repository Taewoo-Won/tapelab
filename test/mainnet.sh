#!/bin/sh
# Mainnet run for the demo (one wallet, one faucet claim = 10 NAND transistors):
#   faucet claim -> tape out a 5-NAND XNOR (student) and a 4-NAND XOR (student who forgot the inverter)
#   -> deploy TapeLabGrader -> createLab(answer key = existing mainnet circuit #10, XNOR by another builder, budget 5)
#   -> submit the good one (recorded) -> DeWEB: open the good circuit's container, write the app, bind the name.
# usage: MODE=fork  sh test/mainnet.sh   (anvil fork on :8547, wallet impersonated and given exactly $FUND wei)
#        MODE=main  sh test/mainnet.sh   (X Layer mainnet, signs with the keystore outside the repo)
# Each step is skipped if already done (state in $ST), so a failed run can be resumed.
set -e; F=${FOUNDRY:-$HOME/.cache/factory/foundry/bin}; W=$HOME/.cache/factory/xlayer/wallet; A=0x6B15b05700089cE8d06c2cC471aF724104235Cdf
P=0x9e2849c04a513fe64db07521cbe52d078d905c0e; FAUCET=0xBC58802002307fD80048e93A6475335eC65a4f39; TOKEN=0xD0faafc5b9149cae7BD9aF64070Fee33C46ed619; KEY=10
N=${NODE:-/usr/local/lib/python3.12/dist-packages/playwright/driver/node}; cd "$(dirname "$0")/.."
if [ "$MODE" = main ]; then R=https://rpc.xlayer.tech; S="--keystore $W/ks/c8 --password-file $W/pw"; ST=$W/mainnet_state
else R=${RPC:-http://127.0.0.1:8547}; S="--unlocked --from $A"; ST=/tmp/c8_fork_state; rm -f $ST
  $F/cast rpc anvil_setBalance $A ${FUND:-0x16345785d8a0000} --rpc-url $R >/dev/null; $F/cast rpc anvil_impersonateAccount $A --rpc-url $R >/dev/null; fi
touch $ST; get() { grep "^$1=" $ST | tail -1 | cut -d= -f2; }; put() { echo "$1=$2" >> $ST; echo "  $1=$2"; }
B0=$($F/cast balance $A --rpc-url $R); echo "start balance $B0 wei"
send() { $F/cast send "$@" --rpc-url $R $S --json | python3 -c "import json,sys;r=json.load(sys.stdin);assert r['status'] in('0x1',1),r;print(r['transactionHash'])"; }
if [ "$($F/cast call $FAUCET 'claimed(address)(bool)' $A --rpc-url $R 2>/dev/null || echo x)" != true ]; then send $FAUCET 'claim()' >/dev/null; fi
echo "NAND tokens: $($F/cast call $TOKEN 'balanceOf(address,uint256)(uint256)' $A 0 --rpc-url $R)"
set -- $($N test/xnor_hex.mjs); GOOD=$1; BUG=$3; FEE=1300000000000000
tape() { n0=$($F/cast to-dec $($F/cast call $P 0x61b8ce8c --rpc-url $R)); send $P 'tapeout(bytes,uint32,uint32)' $1 2 1 --value $FEE >/dev/null
  n1=$($F/cast to-dec $($F/cast call $P 0x61b8ce8c --rpc-url $R)); for i in $(seq $((n0+1)) $n1); do [ "$($F/cast call $P 'ownerOf(uint256)(address)' $i --rpc-url $R)" = "$A" ] && [ "$($F/cast call $P 'netlist(uint256)(bytes)' $i --rpc-url $R)" = "$1" ] && { echo $i; return; }; done; echo "tape-out id not found" >&2; exit 1; }
if [ -z "$(get good)" ]; then X=$(tape $GOOD); put good $X; fi; if [ -z "$(get bug)" ]; then X=$(tape $BUG); put bug $X; fi
if [ -z "$(get grader)" ]; then X=$(cd contracts && $F/forge create src/TapeLabGrader.sol:TapeLabGrader --rpc-url $R $S --broadcast --constructor-args $P | grep -o 'Deployed to: 0x[0-9a-fA-F]*' | awk '{print $3}'); [ -n "$X" ]; put grader $X; fi
G=$(get grader)
if [ -z "$(get lab)" ]; then send $G 'createLab(uint256,uint32,string)' $KEY 5 "Lab 1 · XNOR in five NAND gates" >/dev/null; put lab $(( $($F/cast call $G 'labCount()(uint256)' --rpc-url $R) - 1 )); fi
L=$(get lab); for c in $(get good) $(get bug); do echo "check #$c: $($F/cast call $G 'check(uint256,uint256)(bool,uint256,uint256)' $L $c --rpc-url $R | tr '\n' ' ')"; done
[ -n "$(get submitted)" ] || { send $G 'submit(uint256,uint256)' $L $(get good) >/dev/null; put submitted 1; }
echo "passed[$L][$A] = $($F/cast call $G 'passed(uint256,address)(uint256)' $L $A --rpc-url $R)"
B1=$($F/cast balance $A --rpc-url $R); echo "spent before DeWEB: $(python3 -c "print(($B0-$B1)/1e18)") OKB"
[ -n "$(get deweb)" ] || { [ "$MODE" = main ] && DW="--keystore $W/ks/c8 --password-file $W/pw" || DW="--unlocked --from $A"; SIGN="$DW" RPC=$R FROM=$A sh test/deweb_fork.sh $(get good); put deweb 1; }
B2=$($F/cast balance $A --rpc-url $R); echo "spent total: $(python3 -c "print(($B0-$B2)/1e18)") OKB · left $(python3 -c "print($B2/1e18)") OKB"
echo "demo: key #$KEY, good #$(get good), buggy #$(get bug), grader $G lab $L"
