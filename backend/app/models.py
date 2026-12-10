from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.db import FIXED_COLUMN_IDS

NonEmptyStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
ChatText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)
]
HistoryText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20000)
]
UsernameStr = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=50)
]


class LoginRequest(BaseModel):
    username: str = Field(min_length=1)
    password: str = Field(min_length=1)


class RegisterRequest(BaseModel):
    username: UsernameStr
    password: str = Field(min_length=4, max_length=128)


class Card(BaseModel):
    id: NonEmptyStr
    title: NonEmptyStr
    details: str


class Column(BaseModel):
    id: NonEmptyStr
    title: NonEmptyStr
    cardIds: list[NonEmptyStr]


class Board(BaseModel):
    columns: list[Column]
    cards: dict[str, Card]

    @model_validator(mode="after")
    def check_consistency(self) -> "Board":
        if [column.id for column in self.columns] != list(FIXED_COLUMN_IDS):
            raise ValueError("board must keep all 5 fixed columns in order")
        if any(key != card.id for key, card in self.cards.items()):
            raise ValueError("each card key must match its card id")
        placed = [card_id for column in self.columns for card_id in column.cardIds]
        if len(placed) != len(set(placed)) or set(placed) != set(self.cards):
            raise ValueError("every card must be in exactly one column")
        return self


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: HistoryText


class AIChatRequest(BaseModel):
    message: ChatText
    history: list[ChatMessage] = Field(default_factory=list, max_length=30)


class AIAction(BaseModel):
    type: Literal[
        "create_card",
        "edit_card",
        "move_card",
        "delete_card",
        "clear_board",
        "rename_column",
    ]
    column_id: str | None = None
    card_id: str | None = None
    title: str | None = None
    details: str | None = None
    position: int | None = None


class AIStructuredReply(BaseModel):
    reply: NonEmptyStr
    actions: list[AIAction] = Field(default_factory=list)


class AIChatResponse(BaseModel):
    reply: str
    board_updated: bool
    board: Board
