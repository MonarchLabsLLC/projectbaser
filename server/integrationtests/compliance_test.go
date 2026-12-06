package integrationtests

import (
	"fmt"
	"math"
	"strconv"
	"testing"

	"github.com/mattermost/focalboard/server/model"
	"github.com/mattermost/focalboard/server/utils"
	"github.com/stretchr/testify/require"
)

var (
	OneHour int64 = 360000
	OneDay  int64 = OneHour * 24
	OneYear int64 = OneDay * 365
)

func setupTestHelperForCompliance(t *testing.T, complianceLicense bool) (*TestHelper, Clients) {
	t.Setenv("FOCALBOARD_UNIT_TESTING_COMPLIANCE", strconv.FormatBool(complianceLicense))

	th := SetupTestHelperPluginMode(t)
	clients := setupClients(th)

	return th, clients
}

// Seed the history through the application. The compliance requests below exercise
// the real plugin authentication, license and system permission checks.
func createComplianceBoards(th *TestHelper, count int) []*model.Board {
	th.T.Helper()
	boards := make([]*model.Board, 0, count)
	for i := 0; i < count; i++ {
		board, err := th.Server.App().CreateBoard(&model.Board{TeamID: testTeamID, Type: model.BoardTypeOpen}, userTeamMember, true)
		require.NoError(th.T, err)
		boards = append(boards, board)
	}
	return boards
}

func createComplianceCards(th *TestHelper, count int) (*model.Board, []*model.Card) {
	th.T.Helper()
	board := createComplianceBoards(th, 1)[0]
	cards := make([]*model.Card, 0, count)
	for i := 0; i < count; i++ {
		card, err := th.Server.App().CreateCard(&model.Card{Title: fmt.Sprintf("test card %d", i+1)}, board.ID, userTeamMember, true)
		require.NoError(th.T, err)
		cards = append(cards, card)
	}
	return board, cards
}

func TestGetBoardsForCompliance(t *testing.T) {
	t.Run("missing Features.Compliance license should fail", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, false)
		defer th.TearDown()

		createComplianceBoards(th, 2)

		bcr, resp := clients.Admin.GetBoardsForCompliance(testTeamID, 0, 0)

		th.CheckNotImplemented(resp)
		require.Nil(t, bcr)
	})

	t.Run("a non authenticated user should be rejected", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		createComplianceBoards(th, 2)

		bcr, resp := clients.Anon.GetBoardsForCompliance(testTeamID, 0, 0)

		th.CheckUnauthorized(resp)
		require.Nil(t, bcr)
	})

	t.Run("a user without manage_system permission should be rejected", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		createComplianceBoards(th, 2)

		bcr, resp := clients.TeamMember.GetBoardsForCompliance(testTeamID, 0, 0)

		th.CheckUnauthorized(resp)
		require.Nil(t, bcr)
	})

	t.Run("good call", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		const count = 10
		createComplianceBoards(th, count)

		bcr, resp := clients.Admin.GetBoardsForCompliance(testTeamID, 0, 0)
		th.CheckOK(resp)
		require.False(t, bcr.HasNext)
		require.Len(t, bcr.Results, count)
	})

	t.Run("pagination", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		const count = 20
		const perPage = 3
		createComplianceBoards(th, count)

		boards := make([]*model.Board, 0, count)
		page := 0
		for {
			bcr, resp := clients.Admin.GetBoardsForCompliance(testTeamID, page, perPage)
			page++
			th.CheckOK(resp)
			boards = append(boards, bcr.Results...)
			if !bcr.HasNext {
				break
			}
		}
		require.Len(t, boards, count)
		require.Equal(t, int(math.Floor((count/perPage)+1)), page)
	})

	t.Run("invalid teamID", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		createComplianceBoards(th, 2)

		bcr, resp := clients.Admin.GetBoardsForCompliance(utils.NewID(utils.IDTypeTeam), 0, 0)

		th.CheckBadRequest(resp)
		require.Nil(t, bcr)
	})
}

func TestGetBoardsComplianceHistory(t *testing.T) {
	t.Run("missing Features.Compliance license should fail", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, false)
		defer th.TearDown()

		createComplianceBoards(th, 2)

		bchr, resp := clients.Admin.GetBoardsComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, 0, 0)

		th.CheckNotImplemented(resp)
		require.Nil(t, bchr)
	})

	t.Run("a non authenticated user should be rejected", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		createComplianceBoards(th, 2)

		bchr, resp := clients.Anon.GetBoardsComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, 0, 0)

		th.CheckUnauthorized(resp)
		require.Nil(t, bchr)
	})

	t.Run("a user without manage_system permission should be rejected", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		createComplianceBoards(th, 2)

		bchr, resp := clients.TeamMember.GetBoardsComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, 0, 0)

		th.CheckUnauthorized(resp)
		require.Nil(t, bchr)
	})

	t.Run("good call, exclude deleted", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		const count = 10
		boards := createComplianceBoards(th, count)

		require.NoError(t, th.Server.App().DeleteBoard(boards[0].ID, userTeamMember))
		require.NoError(t, th.Server.App().DeleteBoard(boards[1].ID, userTeamMember))

		bchr, resp := clients.Admin.GetBoardsComplianceHistory(utils.GetMillis()-OneDay, false, testTeamID, 0, 0)
		th.CheckOK(resp)
		require.False(t, bchr.HasNext)
		require.Len(t, bchr.Results, count-2) // two boards deleted
	})

	t.Run("good call, include deleted", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		const count = 10
		boards := createComplianceBoards(th, count)

		require.NoError(t, th.Server.App().DeleteBoard(boards[0].ID, userTeamMember))
		require.NoError(t, th.Server.App().DeleteBoard(boards[1].ID, userTeamMember))

		bchr, resp := clients.Admin.GetBoardsComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, 0, 0)
		th.CheckOK(resp)
		require.False(t, bchr.HasNext)
		require.Len(t, bchr.Results, count+2) // both deleted boards have 2 history records each
	})

	t.Run("pagination", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		const count = 20
		const perPage = 3
		createComplianceBoards(th, count)

		boardHistory := make([]*model.BoardHistory, 0, count)
		page := 0
		for {
			bchr, resp := clients.Admin.GetBoardsComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, page, perPage)
			page++
			th.CheckOK(resp)
			boardHistory = append(boardHistory, bchr.Results...)
			if !bchr.HasNext {
				break
			}
		}
		require.Len(t, boardHistory, count)
		require.Equal(t, int(math.Floor((count/perPage)+1)), page)
	})

	t.Run("invalid teamID", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		createComplianceBoards(th, 2)

		bchr, resp := clients.Admin.GetBoardsComplianceHistory(utils.GetMillis()-OneDay, true, utils.NewID(utils.IDTypeTeam), 0, 0)

		th.CheckBadRequest(resp)
		require.Nil(t, bchr)
	})
}

func TestGetBlocksComplianceHistory(t *testing.T) {
	t.Run("missing Features.Compliance license should fail", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, false)
		defer th.TearDown()

		board, _ := createComplianceCards(th, 2)

		bchr, resp := clients.Admin.GetBlocksComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, board.ID, 0, 0)

		th.CheckNotImplemented(resp)
		require.Nil(t, bchr)
	})

	t.Run("a non authenticated user should be rejected", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		board, _ := createComplianceCards(th, 2)

		bchr, resp := clients.Anon.GetBlocksComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, board.ID, 0, 0)

		th.CheckUnauthorized(resp)
		require.Nil(t, bchr)
	})

	t.Run("a user without manage_system permission should be rejected", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		board, _ := createComplianceCards(th, 2)

		bchr, resp := clients.TeamMember.GetBlocksComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, board.ID, 0, 0)

		th.CheckUnauthorized(resp)
		require.Nil(t, bchr)
	})

	t.Run("good call, exclude deleted", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		const count = 10
		board, cards := createComplianceCards(th, count)

		require.NoError(t, th.Server.App().DeleteBlock(cards[0].ID, userTeamMember))
		require.NoError(t, th.Server.App().DeleteBlock(cards[1].ID, userTeamMember))

		bchr, resp := clients.Admin.GetBlocksComplianceHistory(utils.GetMillis()-OneDay, false, testTeamID, board.ID, 0, 0)
		th.CheckOK(resp)
		require.False(t, bchr.HasNext)
		require.Len(t, bchr.Results, count-2) // 2 blocks deleted
	})

	t.Run("good call, include deleted", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		const count = 10
		board, cards := createComplianceCards(th, count)

		require.NoError(t, th.Server.App().DeleteBlock(cards[0].ID, userTeamMember))
		require.NoError(t, th.Server.App().DeleteBlock(cards[1].ID, userTeamMember))

		bchr, resp := clients.Admin.GetBlocksComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, board.ID, 0, 0)
		th.CheckOK(resp)
		require.False(t, bchr.HasNext)
		require.Len(t, bchr.Results, count+2) // both deleted boards have 2 history records each
	})

	t.Run("pagination", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		const count = 20
		const perPage = 3
		board, _ := createComplianceCards(th, count)

		blockHistory := make([]*model.BlockHistory, 0, count)
		page := 0
		for {
			bchr, resp := clients.Admin.GetBlocksComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, board.ID, page, perPage)
			page++
			th.CheckOK(resp)
			blockHistory = append(blockHistory, bchr.Results...)
			if !bchr.HasNext {
				break
			}
		}
		require.Len(t, blockHistory, count)
		require.Equal(t, int(math.Floor((count/perPage)+1)), page)
	})

	t.Run("invalid teamID", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		board, _ := createComplianceCards(th, 2)

		bchr, resp := clients.Admin.GetBlocksComplianceHistory(utils.GetMillis()-OneDay, true, utils.NewID(utils.IDTypeTeam), board.ID, 0, 0)

		th.CheckBadRequest(resp)
		require.Nil(t, bchr)
	})

	t.Run("invalid boardID", func(t *testing.T) {
		th, clients := setupTestHelperForCompliance(t, true)
		defer th.TearDown()

		createComplianceCards(th, 2)

		bchr, resp := clients.Admin.GetBlocksComplianceHistory(utils.GetMillis()-OneDay, true, testTeamID, utils.NewID(utils.IDTypeBoard), 0, 0)

		th.CheckBadRequest(resp)
		require.Nil(t, bchr)
	})
}
