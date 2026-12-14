from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

from app.db import FIXED_COLUMN_IDS

MAX_CARDS_PER_BOARD = 500

NonEmptyStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
CardTitleStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
CardDetailsStr = Annotated[str, StringConstraints(max_length=5000)]
ColumnTitleStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]
BoardNameStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
BoardDescStr = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
LabelStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)
]
ChatText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)
]
HistoryText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20000)
]
UsernameStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=50)
]
DisplayNameStr = Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]
EmailStr = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]

PriorityType = Literal["low", "medium", "high", "urgent"]
UserRoleType = Literal["admin", "member"]
BoardMemberRoleType = Literal["editor", "viewer"]
BoardAccessRoleType = Literal["owner", "editor", "viewer"]
BoardTemplateType = Literal["starter", "blank", "sprint", "bug_tracker", "roadmap"]


def _validate_optional_email(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return ""
    if " " in cleaned or "@" not in cleaned:
        raise ValueError("Invalid email address")
    local, _, domain = cleaned.partition("@")
    if not local or "." not in domain or domain.startswith(".") or domain.endswith("."):
        raise ValueError("Invalid email address")
    return cleaned


class LoginRequest(BaseModel):
    username: NonEmptyStr
    password: str = Field(min_length=1, max_length=128)


class RegisterRequest(BaseModel):
    username: UsernameStr
    password: str = Field(min_length=4, max_length=128)
    display_name: DisplayNameStr = ""
    email: EmailStr = ""

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        result = _validate_optional_email(value)
        return result or ""


class UserResponse(BaseModel):
    id: int
    username: str
    display_name: str
    email: str
    role: UserRoleType
    is_active: bool
    created_at: str


class AdminUserResponse(UserResponse):
    board_count: int


class DirectoryUserResponse(BaseModel):
    id: int
    username: str
    display_name: str


class UpdateProfileRequest(BaseModel):
    display_name: DisplayNameStr | None = None
    email: EmailStr | None = None

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str | None) -> str | None:
        return _validate_optional_email(value)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=4, max_length=128)


class AdminCreateUserRequest(BaseModel):
    username: UsernameStr
    password: str = Field(min_length=4, max_length=128)
    display_name: DisplayNameStr = ""
    email: EmailStr = ""
    role: UserRoleType = "member"

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        result = _validate_optional_email(value)
        return result or ""


class AdminUpdateUserRequest(BaseModel):
    display_name: DisplayNameStr | None = None
    email: EmailStr | None = None
    role: UserRoleType | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=4, max_length=128)

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str | None) -> str | None:
        return _validate_optional_email(value)


class Subtask(BaseModel):
    id: NonEmptyStr
    title: CardTitleStr
    completed: bool = False


class CardComment(BaseModel):
    id: NonEmptyStr
    author: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)
    ]
    text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
    ]
    created_at: str


class Card(BaseModel):
    id: NonEmptyStr
    title: CardTitleStr
    details: CardDetailsStr = ""
    priority: PriorityType = "medium"
    due_date: str | None = None
    assignee: str | None = None
    labels: list[LabelStr] = Field(default_factory=list, max_length=10)
    subtasks: list[Subtask] = Field(default_factory=list, max_length=50)
    comments: list[CardComment] = Field(default_factory=list, max_length=100)

    @field_validator("due_date", mode="before")
    @classmethod
    def normalize_due_date(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("due_date must be an ISO date string YYYY-MM-DD")
        cleaned = value.strip()
        if not cleaned:
            return None
        try:
            date.fromisoformat(cleaned)
        except ValueError as exc:
            raise ValueError("due_date must be in YYYY-MM-DD format") from exc
        if len(cleaned) != 10:
            raise ValueError("due_date must be in YYYY-MM-DD format")
        return cleaned

    @field_validator("assignee", mode="before")
    @classmethod
    def normalize_assignee(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("assignee must be a string")
        cleaned = value.strip()
        if not cleaned:
            return None
        if len(cleaned) > 50:
            raise ValueError("assignee must be at most 50 characters")
        return cleaned

    @field_validator("labels")
    @classmethod
    def deduplicate_labels(cls, labels: list[str]) -> list[str]:
        seen: set[str] = set()
        unique: list[str] = []
        for label in labels:
            key = label.lower()
            if key not in seen:
                seen.add(key)
                unique.append(label)
        return unique


class Column(BaseModel):
    id: NonEmptyStr
    title: ColumnTitleStr
    cardIds: list[NonEmptyStr]
    wipLimit: int | None = Field(default=None, ge=1, le=100)


class Board(BaseModel):
    columns: list[Column]
    cards: dict[str, Card]

    @model_validator(mode="after")
    def check_consistency(self) -> "Board":
        if [column.id for column in self.columns] != list(FIXED_COLUMN_IDS):
            raise ValueError("board must keep all 5 fixed columns in order")
        if len(self.cards) > MAX_CARDS_PER_BOARD:
            raise ValueError(f"board cannot exceed {MAX_CARDS_PER_BOARD} cards")
        if any(key != card.id for key, card in self.cards.items()):
            raise ValueError("each card key must match its card id")
        placed = [card_id for column in self.columns for card_id in column.cardIds]
        if len(placed) != len(set(placed)) or set(placed) != set(self.cards):
            raise ValueError("every card must be in exactly one column")
        return self


class CreateBoardRequest(BaseModel):
    name: BoardNameStr
    description: BoardDescStr = ""
    template: BoardTemplateType = "starter"


class UpdateBoardMetadataRequest(BaseModel):
    name: BoardNameStr | None = None
    description: BoardDescStr | None = None
    archived: bool | None = None


class DuplicateBoardRequest(BaseModel):
    name: BoardNameStr | None = None


class AddBoardMemberRequest(BaseModel):
    username: NonEmptyStr
    role: BoardMemberRoleType = "editor"


class BoardMemberResponse(BaseModel):
    user_id: int
    username: str
    display_name: str
    role: BoardAccessRoleType
    created_at: str


class BoardSummaryResponse(BaseModel):
    id: int
    name: str
    description: str
    archived: bool
    owner_id: int
    owner_username: str
    access_role: BoardAccessRoleType
    member_count: int
    card_count: int
    done_count: int
    overdue_count: int
    created_at: str
    updated_at: str


class BoardDetailResponse(BaseModel):
    id: int
    name: str
    description: str
    archived: bool
    owner_id: int
    owner_username: str
    access_role: BoardAccessRoleType
    members: list[BoardMemberResponse]
    data: Board
    created_at: str
    updated_at: str


class BoardActivityResponse(BaseModel):
    id: int
    board_id: int
    user_id: int | None
    username: str
    action: str
    details: str
    created_at: str


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: HistoryText


class AIChatRequest(BaseModel):
    message: ChatText
    history: list[ChatMessage] = Field(default_factory=list, max_length=30)
    board_id: int | None = None


class AIAction(BaseModel):
    type: Literal[
        "create_card",
        "edit_card",
        "move_card",
        "delete_card",
        "clear_board",
        "rename_column",
        "set_wip_limit",
    ]
    column_id: str | None = None
    card_id: str | None = None
    title: str | None = None
    details: str | None = None
    position: int | None = None
    priority: PriorityType | None = None
    due_date: str | None = None
    assignee: str | None = None
    labels: list[str] | None = None
    subtasks: list[str] | None = None
    wip_limit: int | None = None


class AIStructuredReply(BaseModel):
    reply: NonEmptyStr
    actions: list[AIAction] = Field(default_factory=list)


class AIChatResponse(BaseModel):
    reply: str
    board_updated: bool
    board: Board
