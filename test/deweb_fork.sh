#!/bin/sh
# DeWEB rehearsal on a fork of X Layer mainnet: open circuit $1's container (opener FEE), write the static app into SiteRegistry
# (putFile ≤ 24,000-byte first chunk + appendChunk), activate the name with DomainBinding.bind, then read every file back and
# compare SHA-256. usage: sh test/deweb_fork.sh <circuit id owned by the test wallet> (fork :8547 from test/fork.mjs)
set -e; F=${FOUNDRY:-$HOME/.cache/factory/foundry/bin}; R=${RPC:-http://127.0.0.1:8547}; A=${FROM:-0x7e57000000000000000000000000000000000c09}; SG=${SIGN:-"--unlocked --from $A"}
P=0x9e2849c04a513fe64db07521cbe52d078d905c0e; PN=414; OP=0x536add8f30f03b69f6fbf29d425a816a0dc50106; SR=0xd6efb7adcc9c83dc4924ad56f6a8e4e969b9adb6; DB=0x68809fd2fb343aa57d0aeb7f33defe477c9666f9
cd "$(dirname "$0")/.."; ID=$1
C=$($F/cast call $OP 'accountOf(address,uint256)(address)' $P $ID --rpc-url $R)
FEE=$($F/cast call $OP 'FEE()(uint256)' --rpc-url $R | awk '{print $1}')
$F/cast send $OP 'open(address,uint256)' $P $ID --value $FEE --rpc-url $R $SG >/dev/null
echo "container $C opened: $($F/cast call $OP 'isOpened(address,uint256)(bool)' $P $ID --rpc-url $R) (fee $FEE wei)"
GAS=0
for f in index.html app.js style.css $(ls lib/*.mjs) $(ls fonts/*.woff2) fonts/OFL.txt; do
  case $f in *.woff2) T="font/woff2";; *.txt) T="text/plain; charset=utf-8";; *.html) T="text/html; charset=utf-8";; *.css) T="text/css; charset=utf-8";; *) T="text/javascript; charset=utf-8";; esac
  H=0x$(sha256sum $f | cut -c1-64); SZ=$(stat -c %s $f); k=0
  while [ $((k*24000)) -lt $SZ ]; do
    D=0x$(dd if=$f bs=24000 skip=$k count=1 2>/dev/null | xxd -p | tr -d '\n')
    if [ $k = 0 ]; then J=$($F/cast send $SR 'putFile(address,string,string,bytes32,bytes)' $C "$f" "$T" $H $D --rpc-url $R $SG --json)
    else J=$($F/cast send $SR 'appendChunk(address,string,uint256,bytes)' $C "$f" $k $D --rpc-url $R $SG --json); fi
    GAS=$((GAS + $(echo "$J" | python3 -c "import json,sys;print(int(json.load(sys.stdin)['gasUsed'],16))"))); k=$((k+1))
  done
  B=$($F/cast call $SR 'read(address,string)(bytes)' $C "$f" --rpc-url $R); B2=$(echo -n "${B#0x}" | xxd -r -p | sha256sum | cut -c1-64)
  [ "0x$B2" = "$H" ] && echo "OK $f $SZ B, $k chunk(s), read-back sha256 matches" || { echo "FAIL $f"; exit 1; }
done
echo "file writes: $GAS gas"
NAME="$ID.2.$PN.tape"; MF=$($F/cast call $DB 'monthlyFee()(uint256)' --rpc-url $R | awk '{print $1}')
$F/cast send $DB 'bind(string,address,uint256)' "$NAME" $C 1 --value $MF --rpc-url $R $SG >/dev/null
echo "activated $NAME (monthly fee $MF wei): isLive=$($F/cast call $DB 'isLive(string,address)(bool)' "$NAME" $C --rpc-url $R) → https://$ID-2-$PN.tapekit.org/"
