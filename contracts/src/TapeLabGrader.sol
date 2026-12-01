// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Minimal view of a TapeOut processor (X Layer). Selectors checked on mainnet 11/26.
interface ITapeOutProcessor {
    function eval(uint256 id, bytes calldata input) external view returns (bytes memory);
    function circuitInfo(uint256 id) external view returns (uint256 nIn, uint256 nOut, uint256 nLatch, uint256 nGates);
    function ownerOf(uint256 id) external view returns (address);
    function netlist(uint256 id) external view returns (bytes memory);
}

/// TapeLab grader: an instructor registers a lab (reference circuit + gate budget); a student submits their own taped-out
/// circuit and this contract grades it on chain by running both circuits through the processor's eval on every input row.
/// No oracle, no TA script — the pass record is as trustworthy as the processor itself.
contract TapeLabGrader {
    struct Lab { address instructor; uint256 refId; uint8 nIn; uint8 nOut; uint32 maxGates; string title; uint16 outLen; bytes table; }
    ITapeOutProcessor public immutable proc;
    Lab[] public labs;
    /// labId => student => passing circuit id (0 = none)
    mapping(uint256 => mapping(address => uint256)) public passed;
    /// labId => circuit id => already used (one circuit counts once — stops passing a classmate's NFT around)
    mapping(uint256 => mapping(uint256 => bool)) public used;

    event LabCreated(uint256 indexed labId, address indexed instructor, uint256 refId, string title);
    event Graded(uint256 indexed labId, address indexed student, uint256 circuitId, bool pass, uint256 wrongRows, uint256 gates);

    constructor(ITapeOutProcessor p) { proc = p; }

    function createLab(uint256 refId, uint32 maxGates, string calldata title) external returns (uint256 labId) {
        (uint256 nIn, uint256 nOut, uint256 nLatch,) = proc.circuitInfo(refId);
        require(nLatch == 0, "sequential reference not supported");
        require(nIn > 0 && nIn <= 10 && nOut > 0 && nOut <= 32, "lab size");
        // Record the reference truth table once (2^nIn rows, eval output bytes per row) so grading runs one eval per row, not two.
        uint256 nb = (nIn + 7) / 8;
        bytes memory first = proc.eval(refId, _row(0, nb));
        uint256 ol = first.length;
        require(ol > 0 && ol <= 32, "output size");
        bytes memory t = new bytes(ol << nIn);
        for (uint256 m = 0; m < (1 << nIn); m++) {
            bytes memory o = m == 0 ? first : proc.eval(refId, _row(m, nb));
            require(o.length == ol, "output size varies");
            for (uint256 j = 0; j < ol; j++) t[m * ol + j] = o[j];
        }
        labs.push(Lab(msg.sender, refId, uint8(nIn), uint8(nOut), maxGates, title, uint16(ol), t));
        labId = labs.length - 1;
        emit LabCreated(labId, msg.sender, refId, title);
    }

    function _row(uint256 m, uint256 nb) private pure returns (bytes memory input) {
        input = new bytes(nb);
        for (uint256 i = 0; i < nb; i++) input[i] = bytes1(uint8(m >> (8 * i)));
    }

    /// Reference outputs stored at createLab (row m = bytes [m*outLen, (m+1)*outLen)).
    function labTable(uint256 labId) external view returns (uint16 outLen, bytes memory table) {
        Lab storage L = labs[labId]; return (L.outLen, L.table);
    }

    function labCount() external view returns (uint256) { return labs.length; }

    /// Read-only preview: same check as submit, no state change. Free to call.
    function check(uint256 labId, uint256 circuitId) public view returns (bool pass, uint256 wrongRows, uint256 gates) {
        Lab storage L = labs[labId];
        (uint256 nIn, uint256 nOut, uint256 nLatch, uint256 g) = proc.circuitInfo(circuitId);
        require(nIn == L.nIn && nOut == L.nOut, "ports differ");
        require(nLatch == 0, "sequential circuits not supported"); // a latch's output depends on past blocks, not only on the input row
        uint256 nb = (uint256(L.nIn) + 7) / 8;
        uint256 ol = L.outLen;
        bytes memory t = L.table;
        for (uint256 m = 0; m < (1 << L.nIn); m++) {
            bytes memory o = proc.eval(circuitId, _row(m, nb));
            bool same = o.length == ol;
            for (uint256 j = 0; same && j < ol; j++) same = o[j] == t[m * ol + j];
            if (!same) wrongRows++;
        }
        gates = g;
        pass = wrongRows == 0 && (L.maxGates == 0 || g <= L.maxGates);
    }

    function submit(uint256 labId, uint256 circuitId) external returns (bool pass) {
        require(proc.ownerOf(circuitId) == msg.sender, "not your circuit");
        require(!used[labId][circuitId], "circuit already graded");
        // The reference netlist is public on chain; a byte-for-byte copy of it is not a submission (near-copies are left to the gradebook's structure check).
        require(keccak256(proc.netlist(circuitId)) != keccak256(proc.netlist(labs[labId].refId)), "copy of reference");
        uint256 wrong; uint256 gates;
        (pass, wrong, gates) = check(labId, circuitId);
        used[labId][circuitId] = true;
        if (pass && passed[labId][msg.sender] == 0) passed[labId][msg.sender] = circuitId;
        emit Graded(labId, msg.sender, circuitId, pass, wrong, gates);
    }
}
