// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title OutcomeToken
 * @notice Minimal ERC-1155-style token used for YES/NO outcome exposure.
 *         Token IDs are derived by BinaryMarketManager as:
 *          - YES: marketId * 2
 *          - NO:  marketId * 2 + 1
 *
 * This implementation includes:
 *  - balance tracking
 *  - operator approvals
 *  - safeTransferFrom/safeBatchTransferFrom (without receiver hooks)
 *  - manager-only mint/burn for protocol-controlled issuance/redemption
 *
 * For production, receiver hooks (ERC1155Receiver) and ERC165 introspection
 * can be added if needed. This contract is intentionally small to keep
 * integration simple for this repo's initial on-chain scaffold.
 */
contract OutcomeToken {
    mapping(uint256 => mapping(address => uint256)) private _balances;
    mapping(address => mapping(address => bool)) private _operatorApprovals;

    string private _baseUri;

    address public manager;

    event TransferSingle(address indexed operator, address indexed from, address indexed to, uint256 id, uint256 value);
    event TransferBatch(address indexed operator, address indexed from, address indexed to, uint256[] ids, uint256[] values);
    event ApprovalForAll(address indexed account, address indexed operator, bool approved);
    event URI(string value, uint256 indexed id);
    event ManagerSet(address indexed manager);

    modifier onlyManager() {
        require(msg.sender == manager, "OT: not manager");
        _;
    }

    constructor(string memory baseUri_) {
        _baseUri = baseUri_;
    }

    function setManager(address manager_) external {
        require(manager == address(0), "OT: manager already set");
        require(manager_ != address(0), "OT: manager zero");
        manager = manager_;
        emit ManagerSet(manager_);
    }

    function uri(uint256) external view returns (string memory) {
        return _baseUri;
    }

    function balanceOf(address account, uint256 id) external view returns (uint256) {
        require(account != address(0), "OT: zero account");
        return _balances[id][account];
    }

    function balanceOfBatch(address[] calldata accounts, uint256[] calldata ids) external view returns (uint256[] memory batchBalances) {
        require(accounts.length == ids.length, "OT: length mismatch");
        batchBalances = new uint256[](accounts.length);
        for (uint256 i = 0; i < accounts.length; i++) {
            address account = accounts[i];
            require(account != address(0), "OT: zero account");
            batchBalances[i] = _balances[ids[i]][account];
        }
    }

    function setApprovalForAll(address operator, bool approved) external {
        require(operator != msg.sender, "OT: self approve");
        _operatorApprovals[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    function isApprovedForAll(address account, address operator) public view returns (bool) {
        return _operatorApprovals[account][operator];
    }

    function safeTransferFrom(address from, address to, uint256 id, uint256 amount, bytes calldata) external {
        require(to != address(0), "OT: to zero");
        address operator = msg.sender;
        require(from == operator || isApprovedForAll(from, operator), "OT: not approved");

        uint256 fromBal = _balances[id][from];
        require(fromBal >= amount, "OT: insufficient");
        unchecked {
            _balances[id][from] = fromBal - amount;
            _balances[id][to] += amount;
        }

        emit TransferSingle(operator, from, to, id, amount);
    }

    function safeBatchTransferFrom(
        address from,
        address to,
        uint256[] calldata ids,
        uint256[] calldata amounts,
        bytes calldata
    ) external {
        require(to != address(0), "OT: to zero");
        require(ids.length == amounts.length, "OT: length mismatch");
        address operator = msg.sender;
        require(from == operator || isApprovedForAll(from, operator), "OT: not approved");

        for (uint256 i = 0; i < ids.length; i++) {
            uint256 id = ids[i];
            uint256 amount = amounts[i];
            uint256 fromBal = _balances[id][from];
            require(fromBal >= amount, "OT: insufficient");
            unchecked {
                _balances[id][from] = fromBal - amount;
                _balances[id][to] += amount;
            }
        }

        emit TransferBatch(operator, from, to, ids, amounts);
    }

    function mint(address to, uint256 id, uint256 amount) external onlyManager {
        require(to != address(0), "OT: to zero");
        require(amount > 0, "OT: zero amount");
        _balances[id][to] += amount;
        emit TransferSingle(msg.sender, address(0), to, id, amount);
    }

    function burn(address from, uint256 id, uint256 amount) external onlyManager {
        require(from != address(0), "OT: from zero");
        require(amount > 0, "OT: zero amount");
        uint256 bal = _balances[id][from];
        require(bal >= amount, "OT: insufficient");
        unchecked {
            _balances[id][from] = bal - amount;
        }
        emit TransferSingle(msg.sender, from, address(0), id, amount);
    }
}

